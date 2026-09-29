package main

import (
	"crypto/rand"
	"encoding/hex"
	"log"
	"os"
	"path/filepath"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Username    string
	Password    string
	Port        string
	JWTSecret   string
	DataDir     string
	SeedSamples bool
}

func LoadConfig() Config {
	// Air/dev runs from backend/; the repo-root .env still needs to apply.
	if err := godotenv.Load(".env"); err != nil {
		_ = godotenv.Load("../.env")
	}

	cfg := Config{
		Username:    getEnv("RT_USERNAME", "admin"),
		Password:    getEnv("RT_PASSWORD", "changeme"),
		Port:        getEnv("RT_PORT", "8080"),
		JWTSecret:   os.Getenv("RT_JWT_SECRET"),
		DataDir:     getEnv("RT_DATA_DIR", "./data"),
		SeedSamples: os.Getenv("RT_SEED_SAMPLE_DATA") == "1",
	}

	if cfg.Password == "changeme" {
		log.Println("WARNING: Using default password. Set RT_PASSWORD environment variable.")
	}

	if cfg.JWTSecret == "" {
		cfg.JWTSecret = loadOrCreateJWTSecret(cfg.DataDir)
	}

	return cfg
}

// loadOrCreateJWTSecret never falls back to a constant: a secret baked into the
// source would let anyone who has read the repo forge a session. A random one
// is kept in the data dir so sessions survive restarts.
func loadOrCreateJWTSecret(dataDir string) string {
	path := filepath.Join(dataDir, "jwt_secret")
	if b, err := os.ReadFile(path); err == nil && len(strings.TrimSpace(string(b))) >= 32 {
		return strings.TrimSpace(string(b))
	}

	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		log.Fatal("Failed to generate JWT secret:", err)
	}
	secret := hex.EncodeToString(buf)

	if err := os.MkdirAll(dataDir, 0755); err != nil {
		log.Fatal("Failed to create data directory:", err)
	}
	if err := os.WriteFile(path, []byte(secret+"\n"), 0600); err != nil {
		log.Fatal("Failed to persist JWT secret:", err)
	}
	log.Printf("RT_JWT_SECRET not set; generated one at %s", path)
	return secret
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}
