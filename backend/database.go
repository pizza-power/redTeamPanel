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
	db, err = sql.Open("sqlite3", dbPath+"?_journal_mode=WAL&_foreign_keys=on")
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
			created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
			updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
		)`,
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
	}

	for _, m := range migrations {
		_, err := db.Exec(m)
		if err != nil && !isAlterTableDuplicate(err) {
			log.Fatal("Migration failed:", err)
		}
	}
}

func isAlterTableDuplicate(err error) bool {
	return err != nil && (
		// SQLite returns "duplicate column name" when column already exists
		contains(err.Error(), "duplicate column name"))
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
