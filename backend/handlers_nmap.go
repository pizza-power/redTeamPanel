package main

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func nmapDir(engagementID int) string {
	return filepath.Join(dataDir, "nmap", fmt.Sprintf("%d", engagementID))
}

// Whitelisted so the sort parameter can never reach the query as raw SQL.
var nmapSortColumns = map[string]string{
	"ip":         "nmap_hosts.ip_num, nmap_hosts.ip",
	"hostname":   "nmap_hosts.hostname",
	"port":       "nmap_ports.port",
	"protocol":   "nmap_ports.protocol",
	"state":      "nmap_ports.state",
	"service":    "nmap_ports.service",
	"product":    "nmap_ports.product",
	"version":    "nmap_ports.version",
	"tunnel":     "nmap_ports.tunnel",
	"method":     "nmap_ports.method",
	"confidence": "nmap_ports.confidence",
	"os_name":    "nmap_hosts.os_name",
	"scan":       "nmap_ports.scan_id",
}

var nmapHostSortColumns = map[string]string{
	"ip":          "nmap_hosts.ip_num, nmap_hosts.ip",
	"hostname":    "nmap_hosts.hostname",
	"os_name":     "nmap_hosts.os_name",
	"open_ports":  "nmap_hosts.open_ports",
	"total_ports": "nmap_hosts.total_ports",
	"mac_vendor":  "nmap_hosts.mac_vendor",
	"status":      "nmap_hosts.status",
	"scan":        "nmap_hosts.scan_id",
}

// Script output is deliberately absent: it is the one field big enough to
// dominate a response, and it is fetched per row from nmap_port_details when
// the user expands a row.
const nmapRowColumns = `
	nmap_ports.id, nmap_ports.scan_id, nmap_scans.original_name, nmap_ports.host_id,
	nmap_hosts.ip, nmap_hosts.hostname, nmap_hosts.mac, nmap_hosts.mac_vendor,
	nmap_hosts.os_name, nmap_hosts.os_accuracy,
	nmap_ports.protocol, nmap_ports.port, nmap_ports.state, nmap_ports.reason,
	nmap_ports.service, nmap_ports.product, nmap_ports.version, nmap_ports.extrainfo,
	nmap_ports.tunnel, nmap_ports.ostype, nmap_ports.method, nmap_ports.confidence,
	nmap_ports.cpe, nmap_ports.scripts`

const nmapFromJoin = `
	FROM nmap_ports
	JOIN nmap_hosts ON nmap_hosts.id = nmap_ports.host_id
	JOIN nmap_scans ON nmap_scans.id = nmap_ports.scan_id`

// Counting never needs the scan name, and dropping that join keeps the count
// on the narrow index rather than reaching into another table per row.
const nmapCountJoin = `
	FROM nmap_ports
	JOIN nmap_hosts ON nmap_hosts.id = nmap_ports.host_id`

// hostScopePredicate is redundant on its face — every port already belongs to
// the engagement through its host — but it is what lets SQLite start from
// idx_nmap_hosts_eng_ipnum and read ports in host-then-port order. Without it
// the only usable index is on nmap_ports, so the default sort degenerates into
// sorting every matching row in a temp b-tree (seconds, at a million rows).
// Removing this makes the ports table dramatically slower.
const hostScopePredicate = " AND nmap_hosts.engagement_id = ?"

type rowScanner interface {
	Scan(...interface{}) error
}

func scanNmapRow(rows rowScanner) (NmapPortRow, error) {
	var r NmapPortRow
	err := rows.Scan(
		&r.ID, &r.ScanID, &r.ScanName, &r.HostID,
		&r.IP, &r.Hostname, &r.MAC, &r.MACVendor, &r.OSName, &r.OSAccuracy,
		&r.Protocol, &r.Port, &r.State, &r.Reason,
		&r.Service, &r.Product, &r.Version, &r.ExtraInfo,
		&r.Tunnel, &r.OSType, &r.Method, &r.Confidence,
		&r.CPE, &r.Scripts,
	)
	return r, err
}

func scanNmapRowWithDetail(rows rowScanner) (NmapPortRow, error) {
	var r NmapPortRow
	err := rows.Scan(
		&r.ID, &r.ScanID, &r.ScanName, &r.HostID,
		&r.IP, &r.Hostname, &r.MAC, &r.MACVendor, &r.OSName, &r.OSAccuracy,
		&r.Protocol, &r.Port, &r.State, &r.Reason,
		&r.Service, &r.Product, &r.Version, &r.ExtraInfo,
		&r.Tunnel, &r.OSType, &r.Method, &r.Confidence,
		&r.CPE, &r.Scripts, &r.ScriptOutput,
	)
	return r, err
}

// GetNmapPortDetail returns the NSE script output for one port.
func GetNmapPortDetail(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	portID, err := strconv.Atoi(c.Param("portId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid port ID"})
		return
	}

	var output string
	err = db.QueryRow(
		`SELECT COALESCE(nmap_port_details.script_output, '')
		 FROM nmap_ports
		 LEFT JOIN nmap_port_details ON nmap_port_details.port_id = nmap_ports.id
		 WHERE nmap_ports.id = ? AND nmap_ports.engagement_id = ?`,
		portID, engagementID,
	).Scan(&output)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Port not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"script_output": output})
}

// parsePortSpec turns nmap-style port syntax ("22,80,8000-8100") into a SQL
// clause. Unparseable fragments are skipped so a half-typed filter still works.
func parsePortSpec(spec string) (string, []interface{}) {
	var singles []int
	var ranges [][2]int

	terms := strings.Split(spec, ",")
	if len(terms) > 128 {
		terms = terms[:128]
	}
	for _, token := range terms {
		token = strings.TrimSpace(token)
		if token == "" {
			continue
		}
		if lo, hi, isRange := strings.Cut(token, "-"); isRange {
			low, errLow := strconv.Atoi(strings.TrimSpace(lo))
			high, errHigh := strconv.Atoi(strings.TrimSpace(hi))
			if errLow != nil || errHigh != nil {
				continue
			}
			if low > high {
				low, high = high, low
			}
			ranges = append(ranges, [2]int{low, high})
			continue
		}
		if v, err := strconv.Atoi(token); err == nil {
			singles = append(singles, v)
		}
	}

	parts := []string{}
	args := []interface{}{}

	if len(singles) > 0 {
		placeholders := make([]string, len(singles))
		for i, v := range singles {
			placeholders[i] = "?"
			args = append(args, v)
		}
		parts = append(parts, fmt.Sprintf("nmap_ports.port IN (%s)", strings.Join(placeholders, ",")))
	}
	for _, r := range ranges {
		parts = append(parts, "(nmap_ports.port >= ? AND nmap_ports.port <= ?)")
		args = append(args, r[0], r[1])
	}

	if len(parts) == 0 {
		return "", nil
	}
	return "(" + strings.Join(parts, " OR ") + ")", args
}

// hostTargetClause matches a host expression against the numeric IP column: a
// CIDR block, a dotted prefix like "10.12.", or a substring of the IP or name.
// Using ip_num for CIDR and prefix keeps these range scans on the index.
func hostTargetClause(expr string) (string, []interface{}) {
	expr = strings.TrimSpace(expr)
	if expr == "" {
		return "", nil
	}

	if _, network, err := net.ParseCIDR(expr); err == nil {
		if v4 := network.IP.To4(); v4 != nil {
			ones, bits := network.Mask.Size()
			if bits == 32 {
				base := ipToNumber(v4.String())
				span := int64(1) << uint(32-ones)
				return "(nmap_hosts.ip_num >= ? AND nmap_hosts.ip_num < ?)",
					[]interface{}{base, base + span}
			}
		}
	}

	// "10.12." or "10.12" — treat as an octet prefix range when it parses.
	trimmed := strings.TrimSuffix(expr, ".")
	octets := strings.Split(trimmed, ".")
	if len(octets) > 0 && len(octets) < 4 {
		valid := true
		values := make([]int64, 0, len(octets))
		for _, o := range octets {
			v, err := strconv.Atoi(o)
			if err != nil || v < 0 || v > 255 {
				valid = false
				break
			}
			values = append(values, int64(v))
		}
		if valid {
			var base int64
			for i, v := range values {
				base |= v << uint(24-8*i)
			}
			span := int64(1) << uint(32-8*len(values))
			return "(nmap_hosts.ip_num >= ? AND nmap_hosts.ip_num < ?)",
				[]interface{}{base, base + span}
		}
	}

	like := "%" + expr + "%"
	return "(nmap_hosts.ip LIKE ? OR nmap_hosts.hostname LIKE ? OR nmap_hosts.hostnames LIKE ?)",
		[]interface{}{like, like, like}
}

// buildNmapFilter turns query parameters into a WHERE clause plus its args.
// Shared by the ports table, the hosts table and every export format so all
// three always agree on what "the current selection" means.
//
// needsHostJoin reports whether any clause references nmap_hosts. Counting
// over a million port rows is noticeably cheaper as a plain index scan, so the
// join is skipped when nothing actually filters on the host.
func buildNmapFilter(c *gin.Context, engagementID int, table string) (where string, args []interface{}, needsHostJoin bool) {
	clauses := []string{table + ".engagement_id = ?"}
	args = []interface{}{engagementID}

	multi := func(param, column string) {
		raw := c.Query(param)
		if raw == "" {
			return
		}
		values := []string{}
		for _, v := range strings.Split(raw, ",") {
			if v = strings.TrimSpace(v); v != "" {
				values = append(values, v)
			}
		}
		if len(values) == 0 {
			return
		}
		placeholders := make([]string, len(values))
		for i, v := range values {
			placeholders[i] = "?"
			args = append(args, v)
		}
		clauses = append(clauses, fmt.Sprintf("%s IN (%s)", column, strings.Join(placeholders, ",")))
		if strings.HasPrefix(column, "nmap_hosts.") {
			needsHostJoin = true
		}
	}

	portScoped := table == "nmap_ports"

	if portScoped {
		multi("state", "nmap_ports.state")
		multi("protocol", "nmap_ports.protocol")
		multi("service", "nmap_ports.service")
	}
	multi("host", "nmap_hosts.ip")

	if scanID := c.Query("scan_id"); scanID != "" {
		if id, err := strconv.Atoi(scanID); err == nil {
			clauses = append(clauses, table+".scan_id = ?")
			args = append(args, id)
		}
	}

	if target := c.Query("target"); target != "" {
		if clause, targetArgs := hostTargetClause(target); clause != "" {
			clauses = append(clauses, clause)
			args = append(args, targetArgs...)
			needsHostJoin = true
		}
	}

	if portScoped {
		if spec := strings.TrimSpace(c.Query("ports")); spec != "" {
			if clause, portArgs := parsePortSpec(spec); clause != "" {
				clauses = append(clauses, clause)
				args = append(args, portArgs...)
			}
		}

		// Only rows where version detection actually identified something.
		if c.Query("has_version") == "1" {
			clauses = append(clauses, "(nmap_ports.product != '' OR nmap_ports.version != '')")
		}
		if c.Query("has_scripts") == "1" {
			clauses = append(clauses, "nmap_ports.scripts != ''")
		}
	} else if c.Query("has_open") == "1" {
		clauses = append(clauses, "nmap_hosts.open_ports > 0")
	}

	if search := strings.TrimSpace(c.Query("search")); search != "" {
		like := "%" + search + "%"
		searchable := []string{
			"nmap_hosts.ip", "nmap_hosts.hostname", "nmap_hosts.hostnames",
			"nmap_hosts.mac", "nmap_hosts.mac_vendor", "nmap_hosts.os_name",
		}
		if portScoped {
			searchable = append(searchable,
				"nmap_ports.service", "nmap_ports.product", "nmap_ports.version",
				"nmap_ports.extrainfo", "nmap_ports.cpe", "nmap_ports.scripts",
			)
		}
		parts := make([]string, 0, len(searchable)+2)
		for _, col := range searchable {
			parts = append(parts, col+" LIKE ?")
			args = append(args, like)
		}
		if portScoped {
			// Port matches numerically so "8080" finds the port, not just text.
			parts = append(parts, "CAST(nmap_ports.port AS TEXT) LIKE ?")
			args = append(args, like)

			// Script output lives in a side table and is the most expensive
			// thing to scan, so it is only searched when explicitly asked for.
			if c.Query("deep_search") == "1" {
				parts = append(parts,
					`nmap_ports.id IN (SELECT port_id FROM nmap_port_details WHERE script_output LIKE ?)`)
				args = append(args, like)
			}
		}
		clauses = append(clauses, "("+strings.Join(parts, " OR ")+")")
		// Free-text search always reaches into host columns.
		needsHostJoin = true
	}

	return "WHERE " + strings.Join(clauses, " AND "), args, needsHostJoin
}

func orderClause(c *gin.Context, columns map[string]string, fallback string) string {
	column, ok := columns[c.Query("sort")]
	if !ok {
		column = fallback
	}
	direction := "ASC"
	if strings.EqualFold(c.Query("dir"), "desc") {
		direction = "DESC"
	}
	return "ORDER BY " + column + " " + direction
}

func pageParams(c *gin.Context) (page, limit int) {
	page, _ = strconv.Atoi(c.DefaultQuery("page", "1"))
	if page < 1 {
		page = 1
	}
	limit, _ = strconv.Atoi(c.DefaultQuery("limit", "50"))
	if limit < 1 || limit > 1000 {
		limit = 50
	}
	return page, limit
}

func engagementExists(id int) bool {
	var exists bool
	db.QueryRow("SELECT EXISTS(SELECT 1 FROM engagements WHERE id = ?)", id).Scan(&exists)
	return exists
}

// UploadNmapScans saves each upload to disk, records an import job, and parses
// in the background. Multi-gigabyte scans take longer than a browser is
// willing to wait on one request, so the response returns job IDs to poll.
func UploadNmapScans(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	if !engagementExists(engagementID) {
		c.JSON(http.StatusNotFound, gin.H{"error": "Engagement not found"})
		return
	}

	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid form data: " + err.Error()})
		return
	}

	files := form.File["files"]
	if len(files) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No files provided"})
		return
	}

	uploader := ""
	if user, ok := CurrentUser(c); ok {
		uploader = user.DisplayName
		if uploader == "" {
			uploader = user.Username
		}
	}

	dir := nmapDir(engagementID)
	if err := os.MkdirAll(dir, 0755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create scan directory"})
		return
	}

	queued := []gin.H{}
	failures := []gin.H{}

	for _, fh := range files {
		src, err := fh.Open()
		if err != nil {
			failures = append(failures, gin.H{"file": fh.Filename, "error": "could not read upload"})
			continue
		}

		// Persist the raw XML first so the import reads from local disk and the
		// original scan stays downloadable.
		storedName := uuid.New().String() + ".xml"
		storedPath := filepath.Join(dir, storedName)
		dst, err := os.Create(storedPath)
		if err != nil {
			src.Close()
			failures = append(failures, gin.H{"file": fh.Filename, "error": "could not save file"})
			continue
		}
		written, copyErr := io.Copy(dst, src)
		dst.Close()
		src.Close()
		if copyErr != nil {
			os.Remove(storedPath)
			failures = append(failures, gin.H{"file": fh.Filename, "error": "upload interrupted"})
			continue
		}

		res, err := db.Exec(
			`INSERT INTO nmap_import_jobs
			 (engagement_id, original_name, status, bytes_total) VALUES (?, ?, 'queued', ?)`,
			engagementID, fh.Filename, written,
		)
		if err != nil {
			os.Remove(storedPath)
			failures = append(failures, gin.H{"file": fh.Filename, "error": err.Error()})
			continue
		}
		jobID64, _ := res.LastInsertId()
		jobID := int(jobID64)

		go runImportJob(jobID, engagementID, storedPath, storedName, fh.Filename, uploader, written)

		queued = append(queued, gin.H{
			"job_id": jobID,
			"file":   fh.Filename,
			"bytes":  written,
		})
	}

	resp := gin.H{"queued": queued}
	if len(failures) > 0 {
		resp["errors"] = failures
	}
	if len(queued) == 0 {
		c.JSON(http.StatusBadRequest, resp)
		return
	}
	c.JSON(http.StatusAccepted, resp)
}

// importSlots bounds concurrent imports so several large uploads can't fight
// over the single SQLite writer.
var importSlots = make(chan struct{}, 2)

func runImportJob(jobID, engagementID int, storedPath, storedName, originalName, uploader string, sizeBytes int64) {
	importSlots <- struct{}{}
	defer func() { <-importSlots }()

	defer invalidateFacetCache(engagementID)

	fail := func(msg string) {
		db.Exec(
			`UPDATE nmap_import_jobs SET status = 'error', error = ?, finished_at = CURRENT_TIMESTAMP
			 WHERE id = ?`, msg, jobID)
		os.Remove(storedPath)
	}

	db.Exec("UPDATE nmap_import_jobs SET status = 'running' WHERE id = ?", jobID)

	file, err := os.Open(storedPath)
	if err != nil {
		fail("could not reopen uploaded file")
		return
	}
	defer file.Close()

	result, err := ImportNmapStream(
		engagementID, file, storedName, originalName, uploader, sizeBytes,
		func(bytesRead int64, hosts, ports int) {
			db.Exec(
				`UPDATE nmap_import_jobs SET bytes_read = ?, hosts_done = ?, ports_done = ?
				 WHERE id = ?`, bytesRead, hosts, ports, jobID)
		},
	)
	if err != nil {
		log.Printf("nmap import job %d failed: %v", jobID, err)
		fail(err.Error())
		return
	}

	// A warning still counts as done: the scan is queryable, but the message
	// explains why the row counts may be short of what was expected.
	db.Exec(
		`UPDATE nmap_import_jobs
		 SET status = 'done', scan_id = ?, hosts_done = ?, ports_done = ?, error = ?,
		     bytes_read = bytes_total, finished_at = CURRENT_TIMESTAMP
		 WHERE id = ?`,
		result.ScanID, result.HostCount, result.PortCount, result.Warning, jobID,
	)
	if result.Warning != "" {
		log.Printf("nmap import job %d completed with a warning: %s", jobID, result.Warning)
	}

	// Row counts have changed by orders of magnitude; without fresh statistics
	// the planner can fall back to table scans on the filter queries.
	if _, err := db.Exec("ANALYZE"); err != nil {
		log.Printf("ANALYZE after import failed: %v", err)
	}
}

// ListNmapImportJobs returns recent jobs so the UI can show import progress
// and surface failures that happened after the upload request completed.
func ListNmapImportJobs(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	rows, err := db.Query(
		`SELECT id, engagement_id, scan_id, original_name, status, error,
		        bytes_total, bytes_read, hosts_done, ports_done, created_at
		 FROM nmap_import_jobs
		 WHERE engagement_id = ?
		   AND (status IN ('queued', 'running', 'error') OR finished_at > datetime('now', '-30 seconds'))
		 ORDER BY id DESC LIMIT 20`,
		engagementID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	jobs := []NmapImportJob{}
	for rows.Next() {
		var j NmapImportJob
		if err := rows.Scan(&j.ID, &j.EngagementID, &j.ScanID, &j.OriginalName,
			&j.Status, &j.Error, &j.BytesTotal, &j.BytesRead,
			&j.HostsDone, &j.PortsDone, &j.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		jobs = append(jobs, j)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, jobs)
}

func DismissNmapImportJob(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	jobID, err := strconv.Atoi(c.Param("jobId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid job ID"})
		return
	}

	db.Exec("DELETE FROM nmap_import_jobs WHERE id = ? AND engagement_id = ?", jobID, engagementID)
	c.Status(http.StatusNoContent)
}

// ListNmapScans is paginated because an engagement can accumulate one upload
// per network segment.
func ListNmapScans(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	page, limit := pageParams(c)

	var total int
	if err := db.QueryRow(
		"SELECT COUNT(*) FROM nmap_scans WHERE engagement_id = ?", engagementID,
	).Scan(&total); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	rows, err := db.Query(
		`SELECT id, engagement_id, original_name, args, scanner, scanner_version,
		        started, finished, elapsed, hosts_up, hosts_total, port_count,
		        size_bytes, uploaded_by, uploaded_at
		 FROM nmap_scans WHERE engagement_id = ?
		 ORDER BY uploaded_at DESC, id DESC LIMIT ? OFFSET ?`,
		engagementID, limit, (page-1)*limit,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	scans := []NmapScan{}
	for rows.Next() {
		var s NmapScan
		if err := rows.Scan(&s.ID, &s.EngagementID, &s.OriginalName, &s.Args, &s.Scanner,
			&s.ScannerVersion, &s.Started, &s.Finished, &s.Elapsed, &s.HostsUp,
			&s.HostsTotal, &s.PortCount, &s.SizeBytes, &s.UploadedBy, &s.UploadedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		scans = append(scans, s)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":        scans,
		"total":       total,
		"page":        page,
		"limit":       limit,
		"total_pages": (total + limit - 1) / limit,
	})
}

func DeleteNmapScan(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	scanID, err := strconv.Atoi(c.Param("scanId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid scan ID"})
		return
	}

	var storedName string
	err = db.QueryRow(
		"SELECT filename FROM nmap_scans WHERE id = ? AND engagement_id = ?",
		scanID, engagementID,
	).Scan(&storedName)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Scan not found"})
		return
	}

	if err := deleteScanRows(scanID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	os.Remove(filepath.Join(nmapDir(engagementID), storedName))
	invalidateFacetCache(engagementID)

	c.Status(http.StatusNoContent)
}

func DownloadNmapScan(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}
	scanID, err := strconv.Atoi(c.Param("scanId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid scan ID"})
		return
	}

	var storedName, originalName string
	err = db.QueryRow(
		"SELECT filename, original_name FROM nmap_scans WHERE id = ? AND engagement_id = ?",
		scanID, engagementID,
	).Scan(&storedName, &originalName)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Scan not found"})
		return
	}

	path := filepath.Join(nmapDir(engagementID), storedName)
	if _, err := os.Stat(path); os.IsNotExist(err) {
		c.JSON(http.StatusNotFound, gin.H{"error": "File not found on disk"})
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%q", originalName))
	c.File(path)
}

// Facets only change when a scan is added or removed, but the UI asks for them
// on every mount. Counting and grouping over a million port rows is too slow
// to repeat on each page load, so the result is cached until a scan changes.
var (
	facetCacheMu sync.Mutex
	facetCache   = map[int]gin.H{}
)

func invalidateFacetCache(engagementID int) {
	facetCacheMu.Lock()
	delete(facetCache, engagementID)
	facetCacheMu.Unlock()
}

// WarmNmapFacets precomputes facets for engagements that already hold scan
// data, so the first visit to the data tab after a restart does not pay for
// grouping over every port row.
func WarmNmapFacets() {
	rows, err := db.Query(
		`SELECT engagement_id, COUNT(*) FROM nmap_ports GROUP BY engagement_id`)
	if err != nil {
		return
	}
	defer rows.Close()

	ids := []int{}
	for rows.Next() {
		var id, count int
		if rows.Scan(&id, &count) == nil && count > 0 {
			ids = append(ids, id)
		}
	}
	if rows.Err() != nil || len(ids) == 0 {
		return
	}

	go func() {
		for _, id := range ids {
			computeNmapFacets(id)
		}
	}()
}

// NmapFacets returns only bounded value sets. Host addresses are deliberately
// excluded — at scale there are too many to put in a dropdown, so hosts are
// filtered through the target expression or the typeahead instead.
func NmapFacets(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	facetCacheMu.Lock()
	cached, ok := facetCache[engagementID]
	facetCacheMu.Unlock()
	if ok {
		c.JSON(http.StatusOK, cached)
		return
	}

	c.JSON(http.StatusOK, computeNmapFacets(engagementID))
}

func computeNmapFacets(engagementID int) gin.H {
	distinct := func(query string, limit int) []string {
		values := []string{}
		rows, err := db.Query(query, engagementID, limit)
		if err != nil {
			return values
		}
		defer rows.Close()
		for rows.Next() {
			var v string
			if rows.Scan(&v) == nil && v != "" {
				values = append(values, v)
			}
		}
		if rows.Err() != nil {
			return []string{}
		}
		return values
	}

	var hostCount, portCount int
	db.QueryRow("SELECT COUNT(*) FROM nmap_hosts WHERE engagement_id = ?", engagementID).Scan(&hostCount)
	db.QueryRow("SELECT COUNT(*) FROM nmap_ports WHERE engagement_id = ?", engagementID).Scan(&portCount)

	result := gin.H{
		"states": distinct(
			"SELECT DISTINCT state FROM nmap_ports WHERE engagement_id = ? ORDER BY state LIMIT ?", 20),
		"protocols": distinct(
			"SELECT DISTINCT protocol FROM nmap_ports WHERE engagement_id = ? ORDER BY protocol LIMIT ?", 20),
		// Services are bounded in practice but capped by frequency so the list
		// stays useful even on an unusual scan.
		"services": distinct(
			`SELECT service FROM nmap_ports WHERE engagement_id = ? AND service != ''
			 GROUP BY service ORDER BY COUNT(*) DESC LIMIT ?`, 300),
		"host_count": hostCount,
		"port_count": portCount,
	}

	facetCacheMu.Lock()
	facetCache[engagementID] = result
	facetCacheMu.Unlock()

	return result
}

// SearchNmapHosts backs the host typeahead: a short, ranked list rather than
// every address in the engagement.
func SearchNmapHosts(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	query := strings.TrimSpace(c.Query("q"))
	args := []interface{}{engagementID}
	where := "WHERE nmap_hosts.engagement_id = ? AND nmap_hosts.ip != ''"
	if query != "" {
		if clause, targetArgs := hostTargetClause(query); clause != "" {
			where += " AND " + clause
			args = append(args, targetArgs...)
		}
	}

	rows, err := db.Query(
		`SELECT nmap_hosts.ip, nmap_hosts.hostname, MAX(nmap_hosts.open_ports)
		 FROM nmap_hosts `+where+`
		 GROUP BY nmap_hosts.ip
		 ORDER BY MIN(nmap_hosts.ip_num) LIMIT 25`,
		args...,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	type suggestion struct {
		IP        string `json:"ip"`
		Hostname  string `json:"hostname"`
		OpenPorts int    `json:"open_ports"`
	}
	out := []suggestion{}
	for rows.Next() {
		var s suggestion
		if err := rows.Scan(&s.IP, &s.Hostname, &s.OpenPorts); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, out)
}

// QueryNmapHosts is the host-level view: one row per scanned host.
func QueryNmapHosts(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	where, args, _ := buildNmapFilter(c, engagementID, "nmap_hosts")
	from := `FROM nmap_hosts JOIN nmap_scans ON nmap_scans.id = nmap_hosts.scan_id`

	var total int
	if err := db.QueryRow("SELECT COUNT(*) FROM nmap_hosts "+where, args...).Scan(&total); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	page, limit := pageParams(c)
	order := orderClause(c, nmapHostSortColumns, "nmap_hosts.ip_num, nmap_hosts.ip")

	rows, err := db.Query(
		`SELECT nmap_hosts.id, nmap_hosts.scan_id, nmap_scans.original_name,
		        nmap_hosts.ip, nmap_hosts.hostname, nmap_hosts.mac, nmap_hosts.mac_vendor,
		        nmap_hosts.status, nmap_hosts.os_name, nmap_hosts.os_accuracy,
		        nmap_hosts.os_family, nmap_hosts.os_device,
		        nmap_hosts.open_ports, nmap_hosts.total_ports,
		        nmap_hosts.distance, nmap_hosts.last_boot `+from+" "+where+" "+order+` LIMIT ? OFFSET ?`,
		append(args, limit, (page-1)*limit)...,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	results := []NmapHostRow{}
	for rows.Next() {
		var h NmapHostRow
		if err := rows.Scan(&h.ID, &h.ScanID, &h.ScanName, &h.IP, &h.Hostname,
			&h.MAC, &h.MACVendor, &h.Status, &h.OSName, &h.OSAccuracy,
			&h.OSFamily, &h.OSDevice, &h.OpenPorts, &h.TotalPorts,
			&h.Distance, &h.LastBoot); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		results = append(results, h)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":        results,
		"total":       total,
		"page":        page,
		"limit":       limit,
		"total_pages": (total + limit - 1) / limit,
	})
}

func QueryNmapPorts(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	where, args, needsHostJoin := buildNmapFilter(c, engagementID, "nmap_ports")

	countFrom := "FROM nmap_ports"
	if needsHostJoin {
		countFrom = nmapCountJoin
	}

	var total int
	if err := db.QueryRow("SELECT COUNT(*) "+countFrom+" "+where, args...).Scan(&total); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	page, limit := pageParams(c)
	order := orderClause(c, nmapSortColumns, "nmap_hosts.ip_num, nmap_hosts.ip, nmap_ports.port")

	query := "SELECT " + nmapRowColumns + nmapFromJoin + " " +
		where + hostScopePredicate + " " + order + " LIMIT ? OFFSET ?"
	rowArgs := append(append([]interface{}{}, args...), engagementID, limit, (page-1)*limit)
	rows, err := db.Query(query, rowArgs...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	results := []NmapPortRow{}
	for rows.Next() {
		row, err := scanNmapRow(rows)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		results = append(results, row)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"data":        results,
		"total":       total,
		"page":        page,
		"limit":       limit,
		"total_pages": (total + limit - 1) / limit,
	})
}

// ExportNmapPorts streams every row matching the current filters straight to
// the response, so exporting hundreds of thousands of rows costs one row of
// memory at a time rather than the whole result set.
func ExportNmapPorts(c *gin.Context) {
	engagementID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid engagement ID"})
		return
	}

	where, args, _ := buildNmapFilter(c, engagementID, "nmap_ports")
	order := orderClause(c, nmapSortColumns, "nmap_hosts.ip_num, nmap_hosts.ip, nmap_ports.port")

	format := c.DefaultQuery("format", "csv")

	// JSON is the full-fidelity format, so it pulls script output back in.
	// The other formats have no column for it and skip the join entirely.
	columns, from := nmapRowColumns, nmapFromJoin
	if format == "json" {
		columns += ", COALESCE(nmap_port_details.script_output, '')"
		from += " LEFT JOIN nmap_port_details ON nmap_port_details.port_id = nmap_ports.id"
	}

	exportArgs := append(append([]interface{}{}, args...), engagementID)
	rows, err := db.Query("SELECT "+columns+from+" "+where+hostScopePredicate+" "+order, exportArgs...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	switch format {
	case "json":
		c.Header("Content-Type", "application/json; charset=utf-8")
		c.Header("Content-Disposition", `attachment; filename="nmap-export.json"`)
		w := c.Writer
		encoder := json.NewEncoder(w)
		w.Write([]byte("[\n"))
		first := true
		for rows.Next() {
			row, err := scanNmapRowWithDetail(rows)
			if err != nil {
				break
			}
			if !first {
				w.Write([]byte(",\n"))
			}
			first = false
			if err := encoder.Encode(row); err != nil {
				break
			}
		}
		w.Write([]byte("]\n"))

	case "targets":
		// host:port per line, ready to pipe into another tool.
		c.Header("Content-Type", "text/plain; charset=utf-8")
		c.Header("Content-Disposition", `attachment; filename="nmap-targets.txt"`)
		for rows.Next() {
			row, err := scanNmapRow(rows)
			if err != nil {
				break
			}
			fmt.Fprintf(c.Writer, "%s:%d\n", row.IP, row.Port)
		}

	case "hosts":
		c.Header("Content-Type", "text/plain; charset=utf-8")
		c.Header("Content-Disposition", `attachment; filename="nmap-hosts.txt"`)
		// Rows arrive grouped by host under every sort that starts with ip;
		// tracking the previous value avoids holding a set of 120k addresses.
		previous := ""
		seen := map[string]bool{}
		trackAll := !strings.HasPrefix(c.Query("sort"), "ip") && c.Query("sort") != ""
		for rows.Next() {
			row, err := scanNmapRow(rows)
			if err != nil {
				break
			}
			if row.IP == "" {
				continue
			}
			if trackAll {
				if seen[row.IP] {
					continue
				}
				seen[row.IP] = true
			} else if row.IP == previous {
				continue
			}
			previous = row.IP
			fmt.Fprintf(c.Writer, "%s\n", row.IP)
		}

	default:
		c.Header("Content-Type", "text/csv; charset=utf-8")
		c.Header("Content-Disposition", `attachment; filename="nmap-export.csv"`)
		w := csv.NewWriter(c.Writer)
		w.Write([]string{
			"ip", "hostname", "mac", "mac_vendor", "os_name", "os_accuracy",
			"protocol", "port", "state", "reason", "service", "product", "version",
			"extrainfo", "tunnel", "ostype", "method", "confidence", "cpe", "scripts", "scan",
		})
		count := 0
		for rows.Next() {
			row, err := scanNmapRow(rows)
			if err != nil {
				break
			}
			w.Write([]string{
				row.IP, row.Hostname, row.MAC, row.MACVendor, row.OSName, strconv.Itoa(row.OSAccuracy),
				row.Protocol, strconv.Itoa(row.Port), row.State, row.Reason, row.Service,
				row.Product, row.Version, row.ExtraInfo, row.Tunnel, row.OSType, row.Method,
				strconv.Itoa(row.Confidence), row.CPE, row.Scripts, row.ScanName,
			})
			// Periodic flush keeps the buffer small and the download responsive.
			if count++; count%2000 == 0 {
				w.Flush()
			}
		}
		w.Flush()
	}
}
