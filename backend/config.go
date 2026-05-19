package main

import (
	"log"
	"os"

	"github.com/joho/godotenv"
)

type Config struct {
	Username  string
	Password  string
	Port      string
	JWTSecret string
	DataDir   string
}

func LoadConfig() Config {
	_ = godotenv.Load()

	cfg := Config{
		Username:  getEnv("RT_USERNAME", "admin"),
		Password:  getEnv("RT_PASSWORD", "changeme"),
		Port:      getEnv("RT_PORT", "8080"),
		JWTSecret: getEnv("RT_JWT_SECRET", "red-team-panel-secret-change-me"),
		DataDir:   getEnv("RT_DATA_DIR", "./data"),
	}

	if cfg.Password == "changeme" {
		log.Println("WARNING: Using default password. Set RT_PASSWORD environment variable.")
	}

	return cfg
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}
