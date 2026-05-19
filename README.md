# Red Team Panel

A self-hosted tool for documenting red team engagements, findings, and evidence. Single binary with embedded frontend and SQLite storage.

## Features

- Engagement-based organization with findings, notes, and timeline views
- Finding tracking with severity, type, status, location, and free-text notes
- Evidence upload (screenshots, files) with inline image preview
- Note attachments and chronological timeline with HTML export
- Pre-built finding templates (Kerberoasting, LLMNR poisoning, etc.)
- Search, pagination, CSV/JSON export
- Dark mode UI
- Single shared login via environment variables
- Ships as one binary -- no external database required

## Quick Start

### From source

Requirements: Go 1.22+, Node.js 18+

```bash
cp .env.template .env   # edit credentials
chmod +x build.sh
./build.sh
./redteampanel
```

### Docker

```bash
docker build -t redteampanel .
docker run -d \
  -p 8080:8080 \
  -v redteam-data:/data \
  -e RT_USERNAME=admin \
  -e RT_PASSWORD=supersecret \
  -e RT_JWT_SECRET=$(openssl rand -hex 32) \
  redteampanel
```

### Development

```bash
# Terminal 1 -- backend
cd backend
RT_DATA_DIR=../data go run .

# Terminal 2 -- frontend (proxies API to :8080)
cd frontend
npm install
npm run dev
```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `RT_USERNAME` | `admin` | Login username |
| `RT_PASSWORD` | `changeme` | Login password |
| `RT_PORT` | `8080` | Server listen port |
| `RT_JWT_SECRET` | (random default) | JWT signing key -- set in production |
| `RT_DATA_DIR` | `./data` | Directory for SQLite database and uploads |

Copy `.env.template` to `.env` to configure locally. Environment variables override `.env` values.

## Project Structure

```
backend/           Go API server (Gin + SQLite)
frontend/          React SPA (Vite + Tailwind + shadcn/ui)
build.sh           Build script (frontend + backend -> single binary)
Dockerfile         Multi-stage Docker build
.env.template      Example configuration
```

## License

Internal use.
