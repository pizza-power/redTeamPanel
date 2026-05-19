#!/bin/bash
set -e

echo "==> Building frontend..."
cd frontend
npm install --silent
npm run build
cd ..

echo "==> Copying frontend dist to backend..."
rm -rf backend/frontend_dist
cp -r frontend/dist backend/frontend_dist

echo "==> Building Go binary..."
cd backend
CGO_ENABLED=1 go build -o ../redteampanel .
cd ..

echo ""
echo "==> Build complete: ./redteampanel"
echo "    Run with: RT_USERNAME=admin RT_PASSWORD=yourpassword ./redteampanel"
