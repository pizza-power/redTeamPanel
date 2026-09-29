# Pentest Panel

A self-hosted tool for documenting penetration test engagements, findings, and evidence. Single binary with embedded frontend and SQLite storage.

## Features

- Engagements with start/end dates, findings, a Gantt schedule, notes, a chronological log, and a markdown test plan
- Schedule JSON import/export (day offsets from kickoff so one template covers many tests)
- Team accounts; staff an engagement and assign people on the Gantt
- Nmap XML import on the Data tab (hosts/ports, filters, CSV/JSON/target-list export)
- Engagement-level file store on the Data tab for other scan results and tool output (Nessus, Burp, BloodHound, loot, etc.) with categories, descriptions, and search
- In-browser preview for safe file types (images, text, logs, JSON, XML, CSV as a table); HTML, SVG, PDF, binaries, and anything unrecognised are download-only
- Finding tracking with severity, type, status, location, and free-text notes
- Evidence upload (screenshots, files) with inline image preview
- Note attachments and chronological log with HTML export
- Pre-built finding templates (Kerberoasting, LLMNR poisoning, etc.)
- Search, pagination, CSV/JSON export
- Dark mode UI
- Ships as one binary -- no external database required

## Quick Start

### From source

Requirements: Go 1.22+, Node.js 18+

```bash
cp .env.template .env   # edit credentials
chmod +x build.sh
./build.sh
./pentestpanel
```

### Docker

```bash
docker build -t pentestpanel .
docker run -d \
  -p 8080:8080 \
  -v pentest-data:/data \
  -e RT_USERNAME=admin \
  -e RT_PASSWORD=supersecret \
  -e RT_JWT_SECRET=$(openssl rand -hex 32) \
  pentestpanel
```

### Development

Air live-reloads the Go API on `.go` changes. `./build.sh` is unchanged and is
what you use for internal-network / production deploys (single binary with the
frontend embedded).

```bash
# Terminal 1 -- backend (Air)
./dev.sh
# equivalent: cd backend && air

# Terminal 2 -- frontend (proxies API to :8080)
cd frontend
npm install
npm run dev
```

Open the app at **http://localhost:5173** during development. Port 8080 serves the
embedded frontend from the last `./build.sh`, which will not show frontend changes.
`dev.sh` also sets `RT_SEED_SAMPLE_DATA=1`, so an empty dev database gets the demo engagement.

Air is a local Go binary (`go install github.com/air-verse/air@latest`).
`./dev.sh` installs it if it is missing, then starts the watcher.

## Schedule templates

Give another AI `docs/schedule-json.md` plus a SOW, kickoff email, or test plan. It should return a single JSON object (`format: pentest-panel-schedule`, version `1`) using **day offsets** from kickoff (`0` = first day), not calendar dates.

On the engagement **Schedule** tab: **Template** → pick kickoff → **Import JSON** (replace or append). **Copy AI spec** and **Download example** are in that same panel. The example file is `docs/schedule-template.example.json`.

Export JSON from a live schedule to reuse it on the next engagement. Assignees must match Team usernames (or display names); unknown names are skipped with a warning.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `RT_USERNAME` | `admin` | Bootstrap account username (created on first start if missing) |
| `RT_PASSWORD` | `changeme` | Bootstrap account password |
| `RT_PORT` | `8080` | Server listen port |
| `RT_JWT_SECRET` | (generated) | JWT signing key. If unset, a random one is generated and kept in `RT_DATA_DIR/jwt_secret` |
| `RT_DATA_DIR` | `./data` | Directory for the SQLite database, all uploads, and the generated JWT secret. Contains client data -- keep it out of git and backups you share |
| `RT_SEED_SAMPLE_DATA` | unset | Set to `1` to load a fictional demo engagement into an empty database (`dev.sh` does this) |

Copy `.env.template` to `.env` to configure locally. Environment variables override `.env` values.

Add further testers on the **Team** page. Click your avatar in the header to change your own password.

The `RT_` prefix and the `redteam.db` filename predate the rename to Pentest Panel and are
kept as-is so existing `.env` files and databases keep working.

## Project Structure

```
backend/           Go API server (Gin + SQLite)
frontend/          React SPA (Vite + Tailwind + shadcn/ui)
docs/              Schedule JSON spec and example template
dev.sh             Local backend live reload (Air)
build.sh           Deploy build (frontend + backend -> single binary)
Dockerfile         Multi-stage Docker build
.env.template      Example configuration
```

## License

Internal use.
