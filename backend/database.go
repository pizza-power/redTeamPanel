package main

import (
	"database/sql"
	"log"
	"os"
	"path/filepath"

	_ "github.com/mattn/go-sqlite3"
)

var db *sql.DB

func InitDB(dataDir string) {
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		log.Fatal("Failed to create data directory:", err)
	}

	dbPath := filepath.Join(dataDir, "redteam.db")
	var err error
	// busy_timeout matters because scan imports run in the background while the
	// UI keeps querying; WAL allows that but a concurrent writer can still
	// briefly lock. synchronous=NORMAL is a large win on bulk inserts.
	db, err = sql.Open("sqlite3", dbPath+
		"?_journal_mode=WAL&_foreign_keys=on&_busy_timeout=15000&_synchronous=NORMAL")
	if err != nil {
		log.Fatal("Failed to open database:", err)
	}

	runMigrations()
}

func runMigrations() {
	migrations := []string{
		`CREATE TABLE IF NOT EXISTS engagements (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			description TEXT DEFAULT '',
			start_date TEXT DEFAULT '',
			end_date TEXT DEFAULT '',
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
		)`,
		`ALTER TABLE engagements ADD COLUMN start_date TEXT DEFAULT ''`,
		`ALTER TABLE engagements ADD COLUMN end_date TEXT DEFAULT ''`,
		`CREATE TABLE IF NOT EXISTS findings (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL,
			title TEXT NOT NULL,
			date TEXT NOT NULL,
			type TEXT DEFAULT '',
			severity TEXT DEFAULT '',
			status TEXT DEFAULT 'open',
			notes TEXT DEFAULT '',
			location TEXT DEFAULT '',
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS evidence (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			finding_id INTEGER NOT NULL,
			filename TEXT NOT NULL,
			original_name TEXT NOT NULL,
			mime_type TEXT DEFAULT '',
			size_bytes INTEGER DEFAULT 0,
			uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (finding_id) REFERENCES findings(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS engagement_notes (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL,
			content TEXT DEFAULT '',
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`ALTER TABLE engagement_notes ADD COLUMN title TEXT DEFAULT ''`,
		`CREATE TABLE IF NOT EXISTS note_attachments (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			note_id INTEGER NOT NULL,
			filename TEXT NOT NULL,
			original_name TEXT NOT NULL,
			mime_type TEXT DEFAULT '',
			size_bytes INTEGER DEFAULT 0,
			uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (note_id) REFERENCES engagement_notes(id) ON DELETE CASCADE
		)`,
		`ALTER TABLE findings ADD COLUMN validated INTEGER DEFAULT 0`,
		`ALTER TABLE findings ADD COLUMN ticketed INTEGER DEFAULT 0`,
		`ALTER TABLE findings ADD COLUMN ticket_ref TEXT DEFAULT ''`,
		`ALTER TABLE engagement_notes ADD COLUMN show_in_timeline INTEGER DEFAULT 1`,
		`CREATE TABLE IF NOT EXISTS test_plans (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL UNIQUE,
			content TEXT DEFAULT '',
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS users (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			username TEXT NOT NULL UNIQUE,
			password_hash TEXT NOT NULL,
			display_name TEXT DEFAULT '',
			role TEXT DEFAULT '',
			initials TEXT DEFAULT '',
			color TEXT DEFAULT '',
			active INTEGER DEFAULT 1,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE IF NOT EXISTS engagement_members (
			engagement_id INTEGER NOT NULL,
			user_id INTEGER NOT NULL,
			PRIMARY KEY (engagement_id, user_id),
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE,
			FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS timeline_tasks (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL,
			title TEXT NOT NULL,
			description TEXT DEFAULT '',
			phase TEXT DEFAULT '',
			start_date TEXT DEFAULT '',
			end_date TEXT DEFAULT '',
			status TEXT DEFAULT 'planned',
			sort_index INTEGER DEFAULT 0,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS timeline_task_assignees (
			task_id INTEGER NOT NULL,
			user_id INTEGER NOT NULL,
			PRIMARY KEY (task_id, user_id),
			FOREIGN KEY (task_id) REFERENCES timeline_tasks(id) ON DELETE CASCADE,
			FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS nmap_scans (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL,
			filename TEXT NOT NULL,
			original_name TEXT NOT NULL,
			args TEXT DEFAULT '',
			scanner TEXT DEFAULT '',
			scanner_version TEXT DEFAULT '',
			started TEXT DEFAULT '',
			finished TEXT DEFAULT '',
			elapsed REAL DEFAULT 0,
			hosts_up INTEGER DEFAULT 0,
			hosts_total INTEGER DEFAULT 0,
			port_count INTEGER DEFAULT 0,
			size_bytes INTEGER DEFAULT 0,
			uploaded_by TEXT DEFAULT '',
			uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS nmap_hosts (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			scan_id INTEGER NOT NULL,
			engagement_id INTEGER NOT NULL,
			ip TEXT DEFAULT '',
			ip_num INTEGER DEFAULT 0,
			ipv6 TEXT DEFAULT '',
			mac TEXT DEFAULT '',
			mac_vendor TEXT DEFAULT '',
			hostname TEXT DEFAULT '',
			hostnames TEXT DEFAULT '',
			status TEXT DEFAULT '',
			status_reason TEXT DEFAULT '',
			os_name TEXT DEFAULT '',
			os_accuracy INTEGER DEFAULT 0,
			os_family TEXT DEFAULT '',
			os_gen TEXT DEFAULT '',
			os_vendor TEXT DEFAULT '',
			os_device TEXT DEFAULT '',
			distance INTEGER DEFAULT 0,
			uptime_seconds INTEGER DEFAULT 0,
			last_boot TEXT DEFAULT '',
			open_ports INTEGER DEFAULT 0,
			total_ports INTEGER DEFAULT 0,
			FOREIGN KEY (scan_id) REFERENCES nmap_scans(id) ON DELETE CASCADE,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS nmap_ports (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			scan_id INTEGER NOT NULL,
			host_id INTEGER NOT NULL,
			engagement_id INTEGER NOT NULL,
			protocol TEXT DEFAULT '',
			port INTEGER DEFAULT 0,
			state TEXT DEFAULT '',
			reason TEXT DEFAULT '',
			service TEXT DEFAULT '',
			product TEXT DEFAULT '',
			version TEXT DEFAULT '',
			extrainfo TEXT DEFAULT '',
			tunnel TEXT DEFAULT '',
			ostype TEXT DEFAULT '',
			method TEXT DEFAULT '',
			confidence INTEGER DEFAULT 0,
			cpe TEXT DEFAULT '',
			scripts TEXT DEFAULT '',
			FOREIGN KEY (scan_id) REFERENCES nmap_scans(id) ON DELETE CASCADE,
			FOREIGN KEY (host_id) REFERENCES nmap_hosts(id) ON DELETE CASCADE,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		// NSE output is by far the largest thing nmap reports — tens of
		// kilobytes per port on an -A scan. Kept out of nmap_ports so that
		// counting, filtering and sorting read a narrow table instead of
		// dragging gigabytes of script text through the page cache. Fetched
		// on demand when a row is expanded.
		`CREATE TABLE IF NOT EXISTS nmap_port_details (
			port_id INTEGER PRIMARY KEY,
			script_output TEXT DEFAULT '',
			FOREIGN KEY (port_id) REFERENCES nmap_ports(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS nmap_import_jobs (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL,
			scan_id INTEGER DEFAULT 0,
			original_name TEXT DEFAULT '',
			status TEXT DEFAULT 'queued',
			error TEXT DEFAULT '',
			bytes_total INTEGER DEFAULT 0,
			bytes_read INTEGER DEFAULT 0,
			hosts_done INTEGER DEFAULT 0,
			ports_done INTEGER DEFAULT 0,
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			finished_at DATETIME,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE TABLE IF NOT EXISTS engagement_files (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			engagement_id INTEGER NOT NULL,
			filename TEXT NOT NULL,
			original_name TEXT NOT NULL,
			mime_type TEXT DEFAULT '',
			size_bytes INTEGER DEFAULT 0,
			category TEXT DEFAULT '',
			description TEXT DEFAULT '',
			uploaded_by TEXT DEFAULT '',
			uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY (engagement_id) REFERENCES engagements(id) ON DELETE CASCADE
		)`,
		`CREATE INDEX IF NOT EXISTS idx_engagement_files_eng ON engagement_files(engagement_id, uploaded_at)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_engagement ON nmap_ports(engagement_id)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_scan ON nmap_ports(scan_id)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_host ON nmap_ports(host_id)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_hosts_scan ON nmap_hosts(scan_id)`,
		// Filter and sort paths for the ports table.
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_eng_state ON nmap_ports(engagement_id, state)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_eng_service ON nmap_ports(engagement_id, service)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_eng_port ON nmap_ports(engagement_id, port)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_host_state ON nmap_ports(host_id, state)`,
		// The default ordering is by host then port. With ports indexed in port
		// order within each host, the planner can walk hosts by numeric IP and
		// stop after one page instead of sorting every matching row.
		`CREATE INDEX IF NOT EXISTS idx_nmap_ports_host_port ON nmap_ports(host_id, port)`,
		// Default ordering and host lookups walk hosts by numeric IP.
		`CREATE INDEX IF NOT EXISTS idx_nmap_hosts_eng_ipnum ON nmap_hosts(engagement_id, ip_num)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_hosts_eng_ip ON nmap_hosts(engagement_id, ip)`,
		`CREATE INDEX IF NOT EXISTS idx_nmap_jobs_engagement ON nmap_import_jobs(engagement_id, created_at)`,
		// Additive columns for databases created before the hosts view existed.
		`ALTER TABLE nmap_hosts ADD COLUMN open_ports INTEGER DEFAULT 0`,
		`ALTER TABLE nmap_hosts ADD COLUMN total_ports INTEGER DEFAULT 0`,
		// Relocate script output written by earlier versions, then reclaim the
		// column. Both statements are no-ops once the move has happened.
		`INSERT OR IGNORE INTO nmap_port_details (port_id, script_output)
		 SELECT id, script_output FROM nmap_ports WHERE script_output != ''`,
		`ALTER TABLE nmap_ports DROP COLUMN script_output`,
	}

	for _, m := range migrations {
		_, err := db.Exec(m)
		if err != nil && !isBenignMigrationError(err) {
			log.Fatal("Migration failed:", err)
		}
	}

	ensureQueryStats()
}

// ensureQueryStats backfills planner statistics for a database that already
// holds scan data but has never been analysed — anything imported before the
// post-import ANALYZE existed, or before the port indexes were added. Without
// statistics SQLite mis-plans the ports table and sorts every matching row.
// It runs in the background because ANALYZE on a multi-gigabyte database takes
// a few seconds and nothing else needs to wait for it.
func ensureQueryStats() {
	var ports int
	if err := db.QueryRow("SELECT COUNT(*) FROM nmap_ports").Scan(&ports); err != nil || ports < 50000 {
		return
	}

	var analysed int
	db.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE name = 'sqlite_stat1'").Scan(&analysed)
	if analysed > 0 {
		return
	}

	go func() {
		log.Println("Collecting query statistics for existing scan data...")
		if _, err := db.Exec("ANALYZE"); err != nil {
			log.Printf("ANALYZE failed: %v", err)
			return
		}
		log.Println("Query statistics ready")
	}()
}

// isBenignMigrationError covers the statements that are expected to fail once
// they have already been applied, so migrations stay idempotent.
func isBenignMigrationError(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return contains(msg, "duplicate column name") || // ADD COLUMN already applied
		contains(msg, "no such column") // DROP COLUMN already applied
}

func contains(s, substr string) bool {
	return len(s) >= len(substr) && searchString(s, substr)
}

func searchString(s, substr string) bool {
	for i := 0; i <= len(s)-len(substr); i++ {
		if s[i:i+len(substr)] == substr {
			return true
		}
	}
	return false
}
