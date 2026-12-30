package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/labstack/echo/v4"
	"github.com/labstack/echo/v4/middleware"
	"golang.org/x/time/rate"

	"mock-ispu/internal/handler"
	"mock-ispu/internal/sse"
	"mock-ispu/internal/store"
	"mock-ispu/internal/webui"
)

type adminSessionManager struct {
	mu       sync.RWMutex
	enabled  bool
	username string
	password string
	sessions map[string]time.Time
}

func newAdminSessionManager(username, password string) *adminSessionManager {
	if username == "" {
		username = "admin"
	}
	return &adminSessionManager{
		enabled:  password != "",
		username: username,
		password: password,
		sessions: make(map[string]time.Time),
	}
}

func (m *adminSessionManager) createSession() string {
	b := make([]byte, 24)
	_, _ = rand.Read(b)
	tok := hex.EncodeToString(b)
	m.mu.Lock()
	m.sessions[tok] = time.Now().Add(24 * time.Hour)
	m.mu.Unlock()
	return tok
}

func (m *adminSessionManager) isValidToken(tok string) bool {
	if !m.enabled {
		return true
	}
	if tok == "" {
		return false
	}
	// Also allow static password to be used as X-Admin-Key / Bearer token for scripts
	if subtle.ConstantTimeCompare([]byte(tok), []byte(m.password)) == 1 {
		return true
	}
	m.mu.RLock()
	exp, ok := m.sessions[tok]
	m.mu.RUnlock()
	if !ok {
		return false
	}
	if time.Now().After(exp) {
		m.mu.Lock()
		delete(m.sessions, tok)
		m.mu.Unlock()
		return false
	}
	return true
}

func (m *adminSessionManager) revokeSession(tok string) {
	m.mu.Lock()
	delete(m.sessions, tok)
	m.mu.Unlock()
}

func (m *adminSessionManager) checkCredentials(user, pass string) bool {
	userOK := subtle.ConstantTimeCompare([]byte(user), []byte(m.username)) == 1
	passOK := subtle.ConstantTimeCompare([]byte(pass), []byte(m.password)) == 1
	return userOK && passOK
}

func extractAdminToken(c echo.Context) string {
	if key := strings.TrimSpace(c.Request().Header.Get("X-Admin-Key")); key != "" {
		return key
	}
	auth := c.Request().Header.Get("Authorization")
	if strings.HasPrefix(auth, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(auth, "Bearer "))
	}
	if q := strings.TrimSpace(c.QueryParam("token")); q != "" {
		return q
	}
	return ""
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8081"
	}
	dataFile := os.Getenv("DATA_FILE")
	if dataFile == "" {
		dataFile = filepath.Join("data", "mock_klhk.json")
	}
	distDir := strings.TrimSpace(os.Getenv("FRONTEND_DIST"))

	adminUser := strings.TrimSpace(os.Getenv("ADMIN_USERNAME"))
	if adminUser == "" {
		adminUser = "admin"
	}
	adminPass := os.Getenv("ADMIN_PASSWORD")
	if adminPass == "" {
		adminPass = os.Getenv("ADMIN_API_KEY")
	}
	if adminPass == "" {
		adminPass = "admin123"
	}
	authMgr := newAdminSessionManager(adminUser, adminPass)

	corsOriginsEnv := strings.TrimSpace(os.Getenv("CORS_ORIGINS"))
	allowOrigins := []string{"*"}
	if corsOriginsEnv != "" {
		parts := strings.Split(corsOriginsEnv, ",")
		allowOrigins = nil
		for _, p := range parts {
			if trimmed := strings.TrimSpace(p); trimmed != "" {
				allowOrigins = append(allowOrigins, trimmed)
			}
		}
	}

	rps := 30.0
	if envRPS := strings.TrimSpace(os.Getenv("RATE_LIMIT_RPS")); envRPS != "" {
		if parsed, err := strconv.ParseFloat(envRPS, 64); err == nil && parsed > 0 {
			rps = parsed
		}
	}

	st, err := store.NewStore(dataFile)
	if err != nil {
		log.Fatalf("Failed to initialize store: %v", err)
	}
	broker := sse.NewBroker()

	klhk := handler.NewKLHKHandler(st, broker)
	admin := handler.NewAdminHandler(st, broker)

	e := echo.New()
	e.HideBanner = true
	e.Use(middleware.Logger())
	e.Use(middleware.Recover())
	e.Use(middleware.BodyLimit("1M"))
	e.Use(middleware.SecureWithConfig(middleware.SecureConfig{
		XSSProtection:         "1; mode=block",
		ContentTypeNosniff:    "nosniff",
		XFrameOptions:         "DENY",
		ReferrerPolicy:        "strict-origin-when-cross-origin",
		ContentSecurityPolicy: "",
	}))
	e.Use(middleware.CORSWithConfig(middleware.CORSConfig{
		AllowOrigins: allowOrigins,
		AllowMethods: []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodOptions},
		AllowHeaders: []string{echo.HeaderOrigin, echo.HeaderContentType, echo.HeaderAccept, echo.HeaderAuthorization, "X-Admin-Key"},
	}))
	e.Use(middleware.RateLimiter(middleware.NewRateLimiterMemoryStoreWithConfig(
		middleware.RateLimiterMemoryStoreConfig{
			Rate:      rate.Limit(rps),
			Burst:     int(rps * 2),
			ExpiresIn: 3 * time.Minute,
		},
	)))

	// Health check (public)
	e.GET("/health", func(c echo.Context) error {
		return c.JSON(http.StatusOK, map[string]string{
			"status":  "ok",
			"service": "aqms-ispu-server",
		})
	})

	// AQMS ISPU API (matches HAWA AQMS integration contract)
	v1 := e.Group("/api/v1")
	v1.POST("/auth", klhk.Auth)
	v1.POST("/aqmdata", klhk.AQMData)

	// Admin Auth endpoints (public)
	e.GET("/admin/auth/status", func(c echo.Context) error {
		tok := extractAdminToken(c)
		return c.JSON(http.StatusOK, map[string]bool{
			"auth_required": authMgr.enabled,
			"authenticated": authMgr.isValidToken(tok),
		})
	})

	e.POST("/admin/auth/login", func(c echo.Context) error {
		if !authMgr.enabled {
			return c.JSON(http.StatusOK, map[string]interface{}{
				"authenticated": true,
				"token":         "",
			})
		}
		var req struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := c.Bind(&req); err != nil {
			return c.JSON(http.StatusBadRequest, map[string]string{"message": "Format login tidak valid"})
		}
		if !authMgr.checkCredentials(req.Username, req.Password) {
			return c.JSON(http.StatusUnauthorized, map[string]string{"message": "Username atau password salah"})
		}
		tok := authMgr.createSession()
		return c.JSON(http.StatusOK, map[string]interface{}{
			"authenticated": true,
			"token":         tok,
		})
	})

	e.POST("/admin/auth/logout", func(c echo.Context) error {
		authMgr.revokeSession(extractAdminToken(c))
		return c.JSON(http.StatusOK, map[string]string{"message": "Logged out"})
	})

	// Protected Admin / Dashboard API
	adm := e.Group("/admin/api", func(next echo.HandlerFunc) echo.HandlerFunc {
		return func(c echo.Context) error {
			if !authMgr.isValidToken(extractAdminToken(c)) {
				return c.JSON(http.StatusUnauthorized, map[string]string{
					"message": "Unauthorized — silakan login ke dashboard terlebih dahulu",
				})
			}
			return next(c)
		}
	})
	adm.GET("/overview", admin.Overview)
	adm.GET("/logs", admin.ListLogs)
	adm.GET("/logs/:id", admin.GetLog)
	adm.DELETE("/logs", admin.ClearLogs)
	adm.GET("/data", admin.ListData)
	adm.GET("/data/export", admin.ExportData)
	adm.DELETE("/data", admin.ClearData)
	adm.GET("/stations", admin.ListStations)
	adm.GET("/tokens", admin.ListTokens)
	adm.POST("/tokens/:id/expire", admin.ExpireToken)
	adm.POST("/tokens/:id/revoke", admin.RevokeToken)
	adm.GET("/settings", admin.GetSettings)
	adm.PUT("/settings", admin.UpdateSettings)
	adm.POST("/simulate/send", admin.SimulateSend)
	adm.GET("/stream", admin.Stream)

	// Serve frontend static files: use FRONTEND_DIST override if set & exists, otherwise use embedded build.
	if distDir != "" {
		if _, err := os.Stat(filepath.Join(distDir, "index.html")); err == nil {
			log.Printf("Serving frontend dashboard from disk: %s", distDir)
			e.GET("/*", func(c echo.Context) error {
				reqPath := c.Request().URL.Path
				if strings.HasPrefix(reqPath, "/api/") || strings.HasPrefix(reqPath, "/admin/") {
					return c.JSON(http.StatusNotFound, map[string]string{"message": "Endpoint tidak ditemukan"})
				}
				fullPath := filepath.Join(distDir, filepath.Clean(reqPath))
				if info, err := os.Stat(fullPath); err == nil && !info.IsDir() {
					return c.File(fullPath)
				}
				return c.File(filepath.Join(distDir, "index.html"))
			})
		}
	} else {
		embeddedFS, err := webui.DistFS()
		if err != nil {
			log.Fatalf("Failed to load embedded frontend: %v", err)
		}
		fileServer := http.FileServer(http.FS(embeddedFS))
		indexHTML, _ := fs.ReadFile(embeddedFS, "index.html")
		log.Printf("Serving frontend dashboard from embedded binary")
		e.GET("/*", func(c echo.Context) error {
			reqPath := c.Request().URL.Path
			if strings.HasPrefix(reqPath, "/api/") || strings.HasPrefix(reqPath, "/admin/") {
				return c.JSON(http.StatusNotFound, map[string]string{"message": "Endpoint tidak ditemukan"})
			}
			clean := strings.TrimPrefix(path.Clean(reqPath), "/")
			if clean == "" || clean == "." {
				return c.HTMLBlob(http.StatusOK, indexHTML)
			}
			if info, err := fs.Stat(embeddedFS, clean); err == nil && !info.IsDir() {
				fileServer.ServeHTTP(c.Response(), c.Request())
				return nil
			}
			return c.HTMLBlob(http.StatusOK, indexHTML)
		})
	}

	log.Printf("AQMS ISPU Server running on http://localhost:%s", port)
	log.Printf("  - Auth URL  : http://localhost:%s/api/v1/auth", port)
	log.Printf("  - Data URL  : http://localhost:%s/api/v1/aqmdata", port)
	log.Printf("  - RateLimit : %.0f req/s (body limit 1MB)", rps)
	if authMgr.enabled {
		log.Printf("  - Admin Auth: ENABLED (user=%s)", authMgr.username)
	}
	e.Logger.Fatal(e.Start(":" + port))
}
