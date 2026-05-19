# Stage 1: Build frontend
FROM node:20-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --silent
COPY frontend/ .
RUN npm run build

# Stage 2: Build Go binary
FROM golang:1.22-alpine AS backend
RUN apk add --no-cache gcc musl-dev
WORKDIR /app/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ .
COPY --from=frontend /app/frontend/dist ./frontend_dist/
RUN CGO_ENABLED=1 go build -o /redteampanel .

# Stage 3: Runtime
FROM alpine:latest
RUN apk add --no-cache ca-certificates
COPY --from=backend /redteampanel /usr/local/bin/redteampanel
VOLUME /data
ENV RT_DATA_DIR=/data
EXPOSE 8080
ENTRYPOINT ["redteampanel"]
