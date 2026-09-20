package main

import (
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net"
	"sort"
	"strconv"
	"strings"
)

// Structures below cover both a bare `-oX` SYN scan and a full `-A` scan
// (service versions, NSE script output, OS matches, traceroute). Anything nmap
// omits simply decodes to a zero value.
//
// Files are decoded one <host> element at a time rather than as a whole
// document, so peak memory stays flat whether the scan covers one host or a
// quarter of a million.

type nmapRunHeader struct {
	Scanner  string
	Args     string
	Version  string
	StartStr string
}

type nmapRunStats struct {
	Finished string
	Elapsed  float64
	HostsUp  int
	HostsAll int
}

type nmapHost struct {
	Status struct {
		State  string `xml:"state,attr"`
		Reason string `xml:"reason,attr"`
	} `xml:"status"`
	Addresses []struct {
		Addr   string `xml:"addr,attr"`
		Type   string `xml:"addrtype,attr"`
		Vendor string `xml:"vendor,attr"`
	} `xml:"address"`
	Hostnames []struct {
		Name string `xml:"name,attr"`
		Type string `xml:"type,attr"`
	} `xml:"hostnames>hostname"`
	Ports []nmapPort `xml:"ports>port"`
	OS    struct {
		Matches []struct {
			Name     string `xml:"name,attr"`
			Accuracy int    `xml:"accuracy,attr"`
			Classes  []struct {
				Type     string `xml:"type,attr"`
				Vendor   string `xml:"vendor,attr"`
				OSFamily string `xml:"osfamily,attr"`
				OSGen    string `xml:"osgen,attr"`
			} `xml:"osclass"`
		} `xml:"osmatch"`
	} `xml:"os"`
	Distance struct {
		Value int `xml:"value,attr"`
	} `xml:"distance"`
	Uptime struct {
		Seconds  int64  `xml:"seconds,attr"`
		LastBoot string `xml:"lastboot,attr"`
	} `xml:"uptime"`
}

type nmapPort struct {
	Protocol string `xml:"protocol,attr"`
	PortID   int    `xml:"portid,attr"`
	State    struct {
		State  string `xml:"state,attr"`
		Reason string `xml:"reason,attr"`
	} `xml:"state"`
	Service struct {
		Name      string   `xml:"name,attr"`
		Product   string   `xml:"product,attr"`
		Version   string   `xml:"version,attr"`
		ExtraInfo string   `xml:"extrainfo,attr"`
		OSType    string   `xml:"ostype,attr"`
		Tunnel    string   `xml:"tunnel,attr"`
		Method    string   `xml:"method,attr"`
		Conf      int      `xml:"conf,attr"`
		CPEs      []string `xml:"cpe"`
	} `xml:"service"`
	Scripts []struct {
		ID     string `xml:"id,attr"`
		Output string `xml:"output,attr"`
	} `xml:"script"`
}

// ipToNumber gives IPv4 addresses a sortable integer so 10.0.0.9 orders before
// 10.0.0.10 instead of after it.
func ipToNumber(s string) int64 {
	ip := net.ParseIP(s)
	if ip == nil {
		return 0
	}
	v4 := ip.To4()
	if v4 == nil {
		return 0
	}
	return int64(v4[0])<<24 | int64(v4[1])<<16 | int64(v4[2])<<8 | int64(v4[3])
}

// countingReader reports how far through the upload we are so an import of a
// multi-gigabyte file can show real progress.
type countingReader struct {
	inner io.Reader
	read  int64
}

func (r *countingReader) Read(p []byte) (int, error) {
	n, err := r.inner.Read(p)
	r.read += int64(n)
	return n, err
}

// Hosts and their ports are written in batches: one transaction per batch
// amortises the commit cost (the dominant expense on a large import) while
// keeping both peak memory and write-lock duration bounded. Whichever limit is
// hit first triggers the flush, so a handful of hosts with thousands of open
// ports is handled as gracefully as many hosts with a few each.
const (
	hostBatchSize = 300
	portBatchSize = 5000
)

type nmapImportResult struct {
	ScanID    int
	HostCount int
	PortCount int
	// Warning is set when the file ended badly but usable hosts were already
	// read, e.g. a scan that was interrupted or a transfer that truncated.
	Warning string
}

// progressFunc is called periodically during an import with cumulative counts.
type progressFunc func(bytesRead int64, hosts, ports int)

// ImportNmapStream decodes an nmap XML stream, writing hosts and ports as it
// goes. The scan row is created up front so hosts can reference it, then
// patched with run statistics once the closing tags are reached.
func ImportNmapStream(
	engagementID int,
	src io.Reader,
	storedName, originalName, uploadedBy string,
	sizeBytes int64,
	onProgress progressFunc,
) (*nmapImportResult, error) {
	counter := &countingReader{inner: src}
	decoder := xml.NewDecoder(counter)
	// Service fingerprints occasionally carry entities the strict decoder
	// rejects; nmap output is machine-generated and safe to be lenient with.
	decoder.Strict = false

	var header nmapRunHeader
	var stats nmapRunStats
	sawRoot := false

	var scanID int
	hostCount := 0
	portCount := 0

	// A scan row is created as soon as the header is read so hosts can
	// reference it. If the file turns out to be truncated or malformed
	// part-way through, that row and everything written under it has to go,
	// otherwise the UI shows a scan that holds a fraction of its own data.
	failed := true
	defer func() {
		if failed && scanID != 0 {
			deleteScanRows(scanID)
		}
	}()

	warning := ""

	batch := make([]nmapHost, 0, hostBatchSize)
	batchPorts := 0

	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		if err := insertHostBatch(scanID, engagementID, batch); err != nil {
			return err
		}
		batch = batch[:0]
		batchPorts = 0
		return nil
	}

decode:
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			if !sawRoot {
				return nil, errors.New("not nmap XML output; re-run the scan with -oX to produce an XML report")
			}
			if hostCount == 0 {
				return nil, fmt.Errorf("unreadable nmap XML: %w", err)
			}
			// Keep the hosts already read; an interrupted scan is still useful.
			warning = fmt.Sprintf("file ended unexpectedly after %d hosts; imported what was readable", hostCount)
			break
		}

		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}

		switch start.Name.Local {
		case "nmaprun":
			sawRoot = true
			for _, attr := range start.Attr {
				switch attr.Name.Local {
				case "scanner":
					header.Scanner = attr.Value
				case "args":
					header.Args = attr.Value
				case "version":
					header.Version = attr.Value
				case "startstr":
					header.StartStr = attr.Value
				}
			}

			scanID, err = createScanRow(engagementID, header, storedName, originalName, uploadedBy, sizeBytes)
			if err != nil {
				return nil, err
			}

		case "host":
			if !sawRoot {
				return nil, errors.New("not nmap XML output; re-run the scan with -oX to produce an XML report")
			}
			var host nmapHost
			if err := decoder.DecodeElement(&host, &start); err != nil {
				if hostCount == 0 {
					return nil, fmt.Errorf("could not read host 1: %w", err)
				}
				warning = fmt.Sprintf("stopped at host %d (%v); imported the %d hosts before it",
					hostCount+1, err, hostCount)
				break decode
			}

			hostCount++
			portCount += len(host.Ports)
			batchPorts += len(host.Ports)
			batch = append(batch, host)

			if len(batch) >= hostBatchSize || batchPorts >= portBatchSize {
				if err := flush(); err != nil {
					return nil, err
				}
				if onProgress != nil {
					onProgress(counter.read, hostCount, portCount)
				}
			}

		case "finished":
			for _, attr := range start.Attr {
				switch attr.Name.Local {
				case "timestr":
					stats.Finished = attr.Value
				case "elapsed":
					stats.Elapsed, _ = strconv.ParseFloat(attr.Value, 64)
				}
			}

		case "hosts":
			// <hosts up= down= total=/> inside <runstats>. The <hosthint>
			// elements nmap emits during a scan have no such attributes.
			for _, attr := range start.Attr {
				switch attr.Name.Local {
				case "up":
					stats.HostsUp, _ = strconv.Atoi(attr.Value)
				case "total":
					stats.HostsAll, _ = strconv.Atoi(attr.Value)
				}
			}
		}
	}

	if !sawRoot || scanID == 0 {
		return nil, errors.New("not nmap XML output; re-run the scan with -oX to produce an XML report")
	}
	if err := flush(); err != nil {
		return nil, err
	}

	// Fall back to observed counts when runstats is absent (interrupted scans).
	if stats.HostsUp == 0 {
		stats.HostsUp = hostCount
	}
	if stats.HostsAll == 0 {
		stats.HostsAll = hostCount
	}

	if _, err := db.Exec(
		`UPDATE nmap_scans SET finished = ?, elapsed = ?, hosts_up = ?, hosts_total = ?,
		 port_count = ? WHERE id = ?`,
		stats.Finished, stats.Elapsed, stats.HostsUp, stats.HostsAll, portCount, scanID,
	); err != nil {
		return nil, err
	}

	if onProgress != nil {
		onProgress(counter.read, hostCount, portCount)
	}

	failed = false
	return &nmapImportResult{
		ScanID: scanID, HostCount: hostCount, PortCount: portCount, Warning: warning,
	}, nil
}

func createScanRow(
	engagementID int,
	header nmapRunHeader,
	storedName, originalName, uploadedBy string,
	sizeBytes int64,
) (int, error) {
	res, err := db.Exec(
		`INSERT INTO nmap_scans
		 (engagement_id, filename, original_name, args, scanner, scanner_version,
		  started, finished, elapsed, hosts_up, hosts_total, port_count, size_bytes, uploaded_by)
		 VALUES (?, ?, ?, ?, ?, ?, ?, '', 0, 0, 0, 0, ?, ?)`,
		engagementID, storedName, originalName, header.Args, header.Scanner,
		header.Version, header.StartStr, sizeBytes, uploadedBy,
	)
	if err != nil {
		return 0, err
	}
	id, _ := res.LastInsertId()
	return int(id), nil
}

// hostValues flattens a decoded host into the column order of nmap_hosts.
func hostValues(scanID, engagementID int, h nmapHost) []interface{} {
	var ip, ipv6, mac, macVendor string
	for _, a := range h.Addresses {
		switch a.Type {
		case "ipv4":
			ip = a.Addr
		case "ipv6":
			ipv6 = a.Addr
		case "mac":
			mac = a.Addr
			macVendor = a.Vendor
		}
	}

	names := make([]string, 0, len(h.Hostnames))
	for _, n := range h.Hostnames {
		names = append(names, n.Name)
	}
	primaryName := ""
	if len(names) > 0 {
		primaryName = names[0]
	}

	// Keep only the highest-accuracy OS guess; the rest are noise in a table.
	var osName, osFamily, osGen, osVendor, osDevice string
	var osAccuracy int
	matches := h.OS.Matches
	sort.SliceStable(matches, func(i, j int) bool { return matches[i].Accuracy > matches[j].Accuracy })
	if len(matches) > 0 {
		best := matches[0]
		osName = best.Name
		osAccuracy = best.Accuracy
		if len(best.Classes) > 0 {
			osFamily = best.Classes[0].OSFamily
			osGen = best.Classes[0].OSGen
			osVendor = best.Classes[0].Vendor
			osDevice = best.Classes[0].Type
		}
	}

	openCount := 0
	for _, p := range h.Ports {
		if p.State.State == "open" {
			openCount++
		}
	}

	return []interface{}{
		scanID, engagementID, ip, ipToNumber(ip), ipv6, mac, macVendor,
		primaryName, strings.Join(names, ", "),
		h.Status.State, h.Status.Reason,
		osName, osAccuracy, osFamily, osGen, osVendor, osDevice,
		h.Distance.Value, h.Uptime.Seconds, h.Uptime.LastBoot,
		openCount, len(h.Ports),
	}
}

// insertHostBatch writes a group of hosts and all of their ports in a single
// transaction, reusing one prepared statement per table.
func insertHostBatch(scanID, engagementID int, hosts []nmapHost) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	hostStmt, err := tx.Prepare(
		`INSERT INTO nmap_hosts
		 (scan_id, engagement_id, ip, ip_num, ipv6, mac, mac_vendor, hostname, hostnames,
		  status, status_reason, os_name, os_accuracy, os_family, os_gen, os_vendor, os_device,
		  distance, uptime_seconds, last_boot, open_ports, total_ports)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
	if err != nil {
		return err
	}
	defer hostStmt.Close()

	portStmt, err := tx.Prepare(
		`INSERT INTO nmap_ports
		 (scan_id, host_id, engagement_id, protocol, port, state, reason, service,
		  product, version, extrainfo, tunnel, ostype, method, confidence, cpe, scripts)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
	if err != nil {
		return err
	}
	defer portStmt.Close()

	detailStmt, err := tx.Prepare(
		`INSERT INTO nmap_port_details (port_id, script_output) VALUES (?, ?)`,
	)
	if err != nil {
		return err
	}
	defer detailStmt.Close()

	var output strings.Builder

	for _, h := range hosts {
		res, err := hostStmt.Exec(hostValues(scanID, engagementID, h)...)
		if err != nil {
			return err
		}
		hostID, err := res.LastInsertId()
		if err != nil {
			return err
		}

		for _, p := range h.Ports {
			scriptIDs := make([]string, 0, len(p.Scripts))
			output.Reset()
			for _, s := range p.Scripts {
				scriptIDs = append(scriptIDs, s.ID)
				output.WriteString(s.ID)
				output.WriteString(":\n")
				output.WriteString(strings.TrimRight(s.Output, "\n"))
				output.WriteString("\n\n")
			}

			res, err := portStmt.Exec(
				scanID, hostID, engagementID, p.Protocol, p.PortID,
				p.State.State, p.State.Reason, p.Service.Name,
				p.Service.Product, p.Service.Version, p.Service.ExtraInfo,
				p.Service.Tunnel, p.Service.OSType, p.Service.Method, p.Service.Conf,
				strings.Join(p.Service.CPEs, ", "),
				strings.Join(scriptIDs, ", "),
			)
			if err != nil {
				return err
			}

			if len(p.Scripts) > 0 {
				portID, err := res.LastInsertId()
				if err != nil {
					return err
				}
				if _, err := detailStmt.Exec(portID, strings.TrimRight(output.String(), "\n")); err != nil {
					return err
				}
			}
		}
	}

	return tx.Commit()
}

// deleteScanRows removes a scan's parsed data in bounded chunks. A single
// DELETE across hundreds of thousands of rows holds a write lock long enough
// to stall concurrent queries. Script output in nmap_port_details is removed
// by the foreign key cascade, one chunk at a time along with its ports.
func deleteScanRows(scanID int) error {
	for _, table := range []string{"nmap_ports", "nmap_hosts"} {
		for {
			res, err := db.Exec(
				fmt.Sprintf("DELETE FROM %s WHERE id IN (SELECT id FROM %s WHERE scan_id = ? LIMIT 20000)", table, table),
				scanID,
			)
			if err != nil {
				return err
			}
			affected, err := res.RowsAffected()
			if err != nil {
				return err
			}
			if affected == 0 {
				break
			}
		}
	}

	_, err := db.Exec("DELETE FROM nmap_scans WHERE id = ?", scanID)
	return err
}
