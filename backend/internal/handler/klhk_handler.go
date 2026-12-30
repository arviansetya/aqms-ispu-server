package handler

import (
	"bytes"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/labstack/echo/v4"

	"mock-ispu/internal/model"
	"mock-ispu/internal/sse"
	"mock-ispu/internal/store"
)

// KLHKHandler serves the mock KLHK / ISPU endpoints consumed by HAWA AQMS.
type KLHKHandler struct {
	store  *store.Store
	broker *sse.Broker
}

func NewKLHKHandler(s *store.Store, b *sse.Broker) *KLHKHandler {
	return &KLHKHandler{store: s, broker: b}
}

func readHeaders(r *http.Request) map[string]string {
	h := make(map[string]string)
	for k, v := range r.Header {
		if len(v) > 0 {
			h[k] = strings.Join(v, ", ")
		}
	}
	return h
}

func prettyJSON(b []byte) string {
	var buf bytes.Buffer
	if err := json.Indent(&buf, b, "", "  "); err != nil {
		return string(b)
	}
	return buf.String()
}

func (h *KLHKHandler) Auth(c echo.Context) error {
	start := time.Now()
	settings := h.store.GetSettings()

	if settings.DelayMS > 0 {
		time.Sleep(time.Duration(settings.DelayMS) * time.Millisecond)
	}

	rawBody, _ := io.ReadAll(c.Request().Body)
	headers := readHeaders(c.Request())

	writeAndLog := func(httpStatus int, resp model.AuthResponse, username string, simulated bool, simReason string) error {
		respBytes, _ := json.Marshal(resp)
		entry := h.store.AddLog(model.RequestLog{
			Timestamp:    time.Now(),
			Method:       c.Request().Method,
			Endpoint:     "/api/v1/auth",
			ClientIP:     c.RealIP(),
			Headers:      headers,
			RequestBody:  prettyJSON(rawBody),
			ResponseBody: prettyJSON(respBytes),
			HTTPStatus:   httpStatus,
			APIStatus:    resp.Status,
			Message:      resp.Message,
			Username:     username,
			LatencyMS:    time.Since(start).Milliseconds(),
			Simulated:    simulated,
			SimReason:    simReason,
		})
		h.broker.Broadcast(model.SSEEvent{Type: "log", Data: entry})
		return c.JSON(httpStatus, resp)
	}

	// Simulation modes for /auth
	switch settings.AuthSimulationMode {
	case "server_error":
		return writeAndLog(http.StatusInternalServerError, model.AuthResponse{
			Status:  0,
			Message: "[SIMULASI] Internal server error pada endpoint auth",
		}, "", true, "auth_simulation_mode=server_error")
	case "invalid_credentials":
		return writeAndLog(http.StatusUnauthorized, model.AuthResponse{
			Status:  0,
			Message: "[SIMULASI] Username atau password salah",
		}, "", true, "auth_simulation_mode=invalid_credentials")
	}

	var req model.AuthRequest
	if err := json.Unmarshal(rawBody, &req); err != nil {
		return writeAndLog(http.StatusBadRequest, model.AuthResponse{
			Status:  0,
			Message: "Invalid request payload",
		}, "", false, "")
	}

	if settings.AuthStrictCredentials {
		ok := false
		for _, cred := range settings.Credentials {
			if cred.Username == req.Username && cred.Password == req.Password {
				ok = true
				break
			}
		}
		if !ok {
			log.Printf("Auth rejected for user: %s", req.Username)
			return writeAndLog(http.StatusUnauthorized, model.AuthResponse{
				Status:  0,
				Message: "Username atau password tidak valid",
			}, req.Username, false, "")
		}
	}

	tok := h.store.IssueToken(req.Username)
	h.broker.Broadcast(model.SSEEvent{Type: "token", Data: tok})
	log.Printf("Auth BERHASIL for user: %s (mode=%s)", req.Username, tok.Mode)

	return writeAndLog(http.StatusOK, model.AuthResponse{
		Status:  1,
		Message: "Autentikasi BERHASIL",
		Token:   tok.Token,
	}, req.Username, false, "")
}

func (h *KLHKHandler) AQMData(c echo.Context) error {
	start := time.Now()
	settings := h.store.GetSettings()

	if settings.DelayMS > 0 {
		time.Sleep(time.Duration(settings.DelayMS) * time.Millisecond)
	}

	rawBody, _ := io.ReadAll(c.Request().Body)
	headers := readHeaders(c.Request())

	// Peek id_stasiun & waktu for logging even if rejected early
	var rawMap map[string]interface{}
	_ = json.Unmarshal(rawBody, &rawMap)
	peekStasiun, _ := rawMap["id_stasiun"].(string)
	peekWaktu, _ := rawMap["waktu"].(string)

	writeAndLog := func(httpStatus int, resp model.DataResponse, simulated bool, simReason string, issues []model.ValidationIssue) error {
		respBytes, _ := json.Marshal(resp)
		entry := h.store.AddLog(model.RequestLog{
			Timestamp:    time.Now(),
			Method:       c.Request().Method,
			Endpoint:     "/api/v1/aqmdata",
			ClientIP:     c.RealIP(),
			Headers:      headers,
			RequestBody:  prettyJSON(rawBody),
			ResponseBody: prettyJSON(respBytes),
			HTTPStatus:   httpStatus,
			APIStatus:    resp.Status,
			Message:      resp.Message,
			IDStasiun:    peekStasiun,
			Waktu:        peekWaktu,
			LatencyMS:    time.Since(start).Milliseconds(),
			Simulated:    simulated,
			SimReason:    simReason,
			Issues:       issues,
		})
		h.broker.Broadcast(model.SSEEvent{Type: "log", Data: entry})
		return c.JSON(httpStatus, resp)
	}

	// One-shot trigger to test HAWA AQMS auto re-auth ("Token Kadaluwarsa")
	if h.store.ConsumeForceNextDataExpired() {
		updated := h.store.GetSettings()
		h.broker.Broadcast(model.SSEEvent{Type: "settings", Data: updated})
		return writeAndLog(http.StatusUnauthorized, model.DataResponse{
			Status:  0,
			Message: "Token Kadaluwarsa, silakan autentikasi ulang",
		}, true, "force_next_data_expired (one-shot)", nil)
	}

	// Continuous simulation modes
	switch settings.DataSimulationMode {
	case "expired_token":
		return writeAndLog(http.StatusUnauthorized, model.DataResponse{
			Status:  0,
			Message: "[SIMULASI] Token Kadaluwarsa",
		}, true, "data_simulation_mode=expired_token", nil)
	case "invalid_token":
		return writeAndLog(http.StatusUnauthorized, model.DataResponse{
			Status:  0,
			Message: "[SIMULASI] Token tidak valid atau kosong",
		}, true, "data_simulation_mode=invalid_token", nil)
	case "rate_limit":
		return writeAndLog(http.StatusTooManyRequests, model.DataResponse{
			Status:  0,
			Message: "[SIMULASI] Terlalu banyak permintaan (Rate Limit)",
		}, true, "data_simulation_mode=rate_limit", nil)
	case "server_error":
		return writeAndLog(http.StatusInternalServerError, model.DataResponse{
			Status:  0,
			Message: "[SIMULASI] Internal server error pada AQMS ISPU Server",
		}, true, "data_simulation_mode=server_error", nil)
	case "soft_fail":
		// Tests HAWA AQMS rule #1: HTTP 200 but status == 0 means failure!
		return writeAndLog(http.StatusOK, model.DataResponse{
			Status:  0,
			Message: "[SIMULASI] Ditolak oleh server (HTTP 200 dengan status 0)",
			Waktu:   peekWaktu,
		}, true, "data_simulation_mode=soft_fail", nil)
	}

	// Validate Bearer token
	authHeader := c.Request().Header.Get("Authorization")
	if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
		log.Printf("Unauthorized request: missing/invalid Bearer header")
		return writeAndLog(http.StatusUnauthorized, model.DataResponse{
			Status:  0,
			Message: "Token tidak valid atau kosong",
		}, false, "", nil)
	}
	tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
	tokRec, reason := h.store.ValidateToken(tokenStr)
	if reason != "" {
		msg := "Token tidak valid atau kosong"
		if reason == "expired" {
			msg = "Token Kadaluwarsa, silakan autentikasi ulang"
		} else if reason == "revoked" {
			msg = "Token telah dicabut (revoked)"
		}
		log.Printf("Unauthorized request (%s) for token: %s", reason, tokenStr)
		return writeAndLog(http.StatusUnauthorized, model.DataResponse{
			Status:  0,
			Message: msg,
		}, false, "", nil)
	}
	h.broker.Broadcast(model.SSEEvent{Type: "token", Data: tokRec})

	// Bind & validate JSON payload
	if rawMap == nil {
		return writeAndLog(http.StatusBadRequest, model.DataResponse{
			Status:  0,
			Message: "Payload tidak sesuai format",
		}, false, "", nil)
	}

	var payload model.KlhkDataPayload
	if err := json.Unmarshal(rawBody, &payload); err != nil {
		return writeAndLog(http.StatusBadRequest, model.DataResponse{
			Status:  0,
			Message: "Payload tidak sesuai format",
		}, false, "", []model.ValidationIssue{{
			Field:    "body",
			Severity: "error",
			Message:  err.Error(),
		}})
	}

	issues, hasError := ValidatePayload(rawMap, payload, settings.ValidationMode == "strict")
	if hasError {
		return writeAndLog(http.StatusBadRequest, model.DataResponse{
			Status:  0,
			Message: "Validasi payload gagal (mode strict)",
			Waktu:   payload.Waktu,
		}, false, "", issues)
	}

	// Atomic duplicate detection & storage (prevents race condition on concurrent requests)
	rec, isDup := h.store.AddRecordAtomic(model.AQMSRecord{
		ReceivedAt: time.Now(),
		IDStasiun:  payload.IDStasiun,
		Waktu:      payload.Waktu,
		Payload:    payload,
		RawJSON:    prettyJSON(rawBody),
		TokenID:    tokRec.ID,
		ClientIP:   c.RealIP(),
		Issues:     issues,
	}, settings.DuplicateMode == "reject")

	if isDup {
		issues = append(issues, model.ValidationIssue{
			Field:    "waktu",
			Severity: "warning",
			Message:  "Data duplikat untuk id_stasiun dan waktu yang sama",
		})
		if settings.DuplicateMode == "reject" {
			return writeAndLog(http.StatusConflict, model.DataResponse{
				Status:  0,
				Message: "Data duplikat ditolak (id_stasiun & waktu sudah ada)",
				Waktu:   payload.Waktu,
			}, false, "", issues)
		}
	}
	h.broker.Broadcast(model.SSEEvent{Type: "data", Data: rec})

	log.Printf("Received data payload from stasiun=%s waktu=%s dup=%v", payload.IDStasiun, payload.Waktu, isDup)

	return writeAndLog(http.StatusOK, model.DataResponse{
		Status:  1,
		Message: "Data berhasil diterima oleh AQMS ISPU Server",
		Waktu:   payload.Waktu,
	}, false, "", issues)
}
