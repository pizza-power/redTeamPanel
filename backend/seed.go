package main

import (
	"log"
	"time"
)

func SeedSampleData() {
	var count int
	db.QueryRow("SELECT COUNT(*) FROM engagements").Scan(&count)
	if count > 0 {
		return
	}

	log.Println("Seeding sample engagement data...")

	baseDate := time.Now().AddDate(0, 0, -6)
	day := func(offset int, hour, min int) time.Time {
		d := baseDate.AddDate(0, 0, offset)
		return time.Date(d.Year(), d.Month(), d.Day(), hour, min, 0, 0, d.Location())
	}

	// Engagement
	res, _ := db.Exec(
		"INSERT INTO engagements (name, description, start_date, end_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
		"ACME Corp Internal Pentest",
		"Internal network penetration test for ACME Corp covering AD, internal web apps, and network infrastructure.",
		day(0, 8, 0).Format("2006-01-02"),
		day(5, 8, 0).Format("2006-01-02"),
		day(0, 8, 0), day(0, 8, 0),
	)
	engID, _ := res.LastInsertId()

	// Notes (timeline entries)
	notes := []struct {
		title   string
		content string
		at      time.Time
	}{
		{"Kickoff & Scoping", "Met with ACME security team. Scope: 10.10.0.0/16 internal network, AD domain acme.local, internal web portals. Rules of engagement signed.", day(0, 9, 0)},
		{"Passive Reconnaissance", "Ran internal DNS enumeration and identified 47 hosts. Collected LDAP info from domain controllers. Mapped subnet layout from DHCP leases.", day(0, 14, 30)},
		{"Network Scanning Complete", "Nmap full port scan of 10.10.0.0/16 finished. Found 12 web servers, 3 MSSQL instances, 2 FTP servers with anonymous login, SMB signing disabled on 80% of hosts.", day(1, 10, 0)},
		{"LLMNR/NBT-NS Poisoning", "Ran Responder on VLAN 10 for 2 hours. Captured 8 NTLMv2 hashes. 3 cracked within 15 minutes using rockyou wordlist.", day(1, 15, 0)},
		{"Initial Foothold Established", "Used cracked credentials (jsmith:Summer2026!) to authenticate to file server FS01. Found plaintext credentials in \\\\FS01\\IT\\scripts\\deploy.ps1 for svc_deploy service account.", day(2, 9, 30)},
		{"Lateral Movement to App Server", "svc_deploy had local admin on WEBAPP01. Used PSExec to get a shell. Dumped LSASS - recovered DA candidate hash for t.admin.", day(2, 14, 0)},
		{"BloodHound Analysis", "Ingested AD data with SharpHound. Found shortest path from svc_deploy -> WEBAPP01 (local admin) -> t.admin (RDP session) -> Domain Admins group via GenericAll on OU.", day(3, 10, 0)},
		{"Domain Admin Achieved", "Performed pass-the-hash with t.admin NTLM hash to DC01. Confirmed DA access. DCSync to extract krbtgt hash as proof.", day(3, 16, 0)},
		{"Web Application Testing", "Tested internal HR portal at https://hr.acme.local. Found stored XSS in employee notes field and IDOR allowing access to any employee record by changing the ID parameter.", day(4, 9, 0)},
		{"Report Drafting Begins", "Compiled all findings. Writing executive summary and remediation recommendations. Debrief with ACME team scheduled for Friday.", day(5, 11, 0)},
	}

	for _, n := range notes {
		db.Exec(
			"INSERT INTO engagement_notes (engagement_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
			engID, n.title, n.content, n.at, n.at,
		)
	}

	// Findings
	findings := []struct {
		title    string
		date     string
		fType    string
		severity string
		status   string
		notes    string
		location string
		at       time.Time
	}{
		{
			"LLMNR/NBT-NS Poisoning - NTLMv2 Hash Capture",
			day(1, 15, 0).Format("2006-01-02"),
			"network", "high", "open",
			"LLMNR and NBT-NS are enabled across the internal network. Responder captured 8 NTLMv2 hashes on VLAN 10 within 2 hours, 3 of which cracked in under 15 minutes with common wordlists.",
			"10.10.10.0/24 (VLAN 10)",
			day(1, 15, 0),
		},
		{
			"SMB Signing Disabled",
			day(1, 10, 0).Format("2006-01-02"),
			"network", "medium", "open",
			"SMB signing is not required on approximately 80% of scanned hosts. This enables NTLM relay attacks against these systems.",
			"10.10.0.0/16",
			day(1, 10, 0),
		},
		{
			"Cleartext Credentials in Network Share",
			day(2, 9, 30).Format("2006-01-02"),
			"credentials", "high", "open",
			"Plaintext credentials for the svc_deploy service account were found in a PowerShell deployment script on a world-readable file share: \\\\FS01\\IT\\scripts\\deploy.ps1",
			"\\\\FS01\\IT\\scripts\\deploy.ps1",
			day(2, 9, 30),
		},
		{
			"Stored XSS in HR Portal",
			day(4, 9, 0).Format("2006-01-02"),
			"web", "medium", "open",
			"The employee notes field in the internal HR portal does not sanitize user input. Stored JavaScript executes when any user views the affected employee record.",
			"https://hr.acme.local/employee/notes",
			day(4, 9, 0),
		},
		{
			"IDOR - Employee Record Access",
			day(4, 9, 0).Format("2006-01-02"),
			"web", "high", "open",
			"The HR portal API endpoint /api/employees/{id} does not validate that the requesting user has access to the specified employee record. Changing the ID parameter returns any employee's PII including SSN and salary.",
			"https://hr.acme.local/api/employees/{id}",
			day(4, 9, 0),
		},
		{
			"Weak Active Directory Passwords",
			day(1, 15, 0).Format("2006-01-02"),
			"credentials", "high", "open",
			"3 out of 8 captured hashes cracked using rockyou wordlist. Passwords followed predictable patterns (Season+Year). No account lockout policy enforced.",
			"acme.local",
			day(1, 15, 0),
		},
		{
			"Domain Admin via Attack Chain",
			day(3, 16, 0).Format("2006-01-02"),
			"ad", "high", "open",
			"Full domain compromise achieved in 3 days: LLMNR poisoning -> cracked hash -> cleartext creds in share -> local admin on app server -> session hijack -> DA via GenericAll ACL. DCSync performed as proof.",
			"DC01.acme.local",
			day(3, 16, 0),
		},
	}

	for _, f := range findings {
		db.Exec(
			`INSERT INTO findings (engagement_id, title, date, type, severity, status, notes, location, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			engID, f.title, f.date, f.fType, f.severity, f.status, f.notes, f.location, f.at, f.at,
		)
	}

	log.Println("Sample data seeded: 1 engagement, 10 notes, 7 findings")
}
