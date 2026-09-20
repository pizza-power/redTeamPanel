package main

import (
	"database/sql"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
)

var jwtSecret []byte

// sessionCookie carries the same JWT as the Authorization header. It exists only
// so that <img src> and download links authenticate, since browsers never
// attach an Authorization header to those requests.
const sessionCookie = "rt_session"

const sessionTTL = 24 * time.Hour

func InitAuth(secret string) {
	jwtSecret = []byte(secret)
}

func HashPassword(plain string) (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(plain), bcrypt.DefaultCost)
	return string(h), err
}

// EnsureBootstrapUser keeps the account named by RT_USERNAME present so the
// break-glass credentials always resolve to a real, assignable identity.
func EnsureBootstrapUser(cfg Config) {
	var id int
	err := db.QueryRow("SELECT id FROM users WHERE username = ?", cfg.Username).Scan(&id)
	if err == nil {
		return
	}
	if err != sql.ErrNoRows {
		log.Println("Failed to check bootstrap user:", err)
		return
	}

	hash, err := HashPassword(cfg.Password)
	if err != nil {
		log.Fatal("Failed to hash bootstrap password:", err)
	}

	now := time.Now()
	_, err = db.Exec(
		`INSERT INTO users (username, password_hash, display_name, role, initials, color, active, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
		cfg.Username, hash, cfg.Username, "Admin", initialsFor(cfg.Username), "#dc2626", now, now,
	)
	if err != nil {
		log.Println("Failed to create bootstrap user:", err)
		return
	}
	log.Printf("Created bootstrap account %q from RT_USERNAME/RT_PASSWORD", cfg.Username)
}

func initialsFor(name string) string {
	parts := strings.Fields(name)
	switch {
	case len(parts) == 0:
		return "?"
	case len(parts) == 1:
		if len(parts[0]) >= 2 {
			return strings.ToUpper(parts[0][:2])
		}
		return strings.ToUpper(parts[0])
	default:
		return strings.ToUpper(parts[0][:1] + parts[1][:1])
	}
}

func generateToken(u User) (string, error) {
	claims := jwt.MapClaims{
		"uid": u.ID,
		"sub": u.Username,
		"exp": time.Now().Add(sessionTTL).Unix(),
		"iat": time.Now().Unix(),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(jwtSecret)
}

func scanUser(row interface{ Scan(...interface{}) error }) (User, error) {
	var u User
	err := row.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.Initials, &u.Color, &u.Active, &u.CreatedAt, &u.UpdatedAt)
	return u, err
}

// Table-qualified so the same list works in queries that join users.
const userColumns = "users.id, users.username, users.display_name, users.role, users.initials, users.color, users.active, users.created_at, users.updated_at"

func findUserByID(id int) (User, error) {
	return scanUser(db.QueryRow("SELECT "+userColumns+" FROM users WHERE users.id = ?", id))
}

func findUserByUsername(username string) (User, error) {
	return scanUser(db.QueryRow("SELECT "+userColumns+" FROM users WHERE users.username = ?", username))
}

func LoginHandler(cfg Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req LoginRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
			return
		}

		user, ok := authenticate(cfg, req.Username, req.Password)
		if !ok {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid credentials"})
			return
		}

		token, err := generateToken(user)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate token"})
			return
		}

		c.SetSameSite(http.SameSiteLaxMode)
		c.SetCookie(sessionCookie, token, int(sessionTTL.Seconds()), "/api", "", false, true)

		c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
	}
}

func authenticate(cfg Config, username, password string) (User, bool) {
	var hash string
	var active bool
	err := db.QueryRow("SELECT password_hash, active FROM users WHERE username = ?", username).Scan(&hash, &active)

	if err == nil && active && bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil {
		u, err := findUserByUsername(username)
		return u, err == nil
	}

	// Break-glass: the RT_USERNAME/RT_PASSWORD pair always works, even if that
	// account's stored password was changed or the row was deleted.
	if username == cfg.Username && password == cfg.Password {
		if err == sql.ErrNoRows {
			EnsureBootstrapUser(cfg)
		} else if !active {
			db.Exec("UPDATE users SET active = 1, updated_at = ? WHERE username = ?", time.Now(), username)
		}
		u, err := findUserByUsername(username)
		if err == nil {
			log.Printf("Break-glass login used for %q", username)
			return u, true
		}
	}

	return User{}, false
}

func parseToken(raw string) (User, bool) {
	token, err := jwt.Parse(raw, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return jwtSecret, nil
	})
	if err != nil || !token.Valid {
		return User{}, false
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return User{}, false
	}
	uid, ok := claims["uid"].(float64)
	if !ok {
		return User{}, false
	}

	// Resolved per request so deactivating an account takes effect immediately
	// instead of waiting out the token's 24 hour lifetime.
	user, err := findUserByID(int(uid))
	if err != nil || !user.Active {
		return User{}, false
	}
	return user, true
}

func bearerToken(c *gin.Context) string {
	authHeader := c.GetHeader("Authorization")
	if authHeader == "" {
		return ""
	}
	parts := strings.SplitN(authHeader, " ", 2)
	if len(parts) != 2 || parts[0] != "Bearer" {
		return ""
	}
	return parts[1]
}

func AuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		raw := bearerToken(c)
		if raw == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "No authorization header"})
			c.Abort()
			return
		}

		user, ok := parseToken(raw)
		if !ok {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid or expired token"})
			c.Abort()
			return
		}

		c.Set("user", user)
		c.Next()
	}
}

// DownloadAuthMiddleware also accepts the session cookie so inline previews and
// download links work without JavaScript rewriting every URL.
func DownloadAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		raw := bearerToken(c)
		if raw == "" {
			if cookie, err := c.Cookie(sessionCookie); err == nil {
				raw = cookie
			}
		}
		if raw == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Authentication required"})
			c.Abort()
			return
		}

		user, ok := parseToken(raw)
		if !ok {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid or expired session"})
			c.Abort()
			return
		}

		c.Set("user", user)
		c.Next()
	}
}

func CurrentUser(c *gin.Context) (User, bool) {
	v, exists := c.Get("user")
	if !exists {
		return User{}, false
	}
	u, ok := v.(User)
	return u, ok
}
