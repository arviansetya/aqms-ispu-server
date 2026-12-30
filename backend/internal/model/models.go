package model

import "time"

// AuthRequest matches KLHK /api/v1/auth request body.
type AuthRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

// AuthResponse matches KLHK /api/v1/auth response body.
type AuthResponse struct {
	Status  int    `json:"status"`
	Message string `json:"message"`
	Token   string `json:"token"`
}

// DataResponse matches KLHK /api/v1/aqmdata response body.
type DataResponse struct {
	Status  int    `json:"status"`
	Message string `json:"message"`
	Waktu   string `json:"waktu"`
}

// KlhkDataPayload matches HAWA AQMS client payload sent to /api/v1/aqmdata.
type KlhkDataPayload struct {
	IDStasiun     string  `json:"id_stasiun"`
	Waktu         string  `json:"waktu"`
	PM10          float64 `json:"pm10"`
	PM25          float64 `json:"pm25"`
	SO2           float64 `json:"so2"`
	CO            float64 `json:"co"`
	O3            float64 `json:"o3"`
	NO2           float64 `json:"no2"`
	HC            float64 `json:"hc"`
	WS            float64 `json:"ws"`
	WD            float64 `json:"wd"`
	StatPM10      int     `json:"stat_pm10"`
	StatPM25      int     `json:"stat_pm25"`
	StatSO2       int     `json:"stat_so2"`
	StatCO        int     `json:"stat_co"`
	StatO3        int     `json:"stat_o3"`
	StatNO2       int     `json:"stat_no2"`
	StatHC        int     `json:"stat_hc"`
	Humidity      float64 `json:"humidity"`
	Temperature   float64 `json:"temperature"`
	Pressure      float64 `json:"pressure"`
	SR            float64 `json:"sr"`
	RainIntensity float64 `json:"rain_intensity"`
}

// Credential defines an allowed username/password pair when strict auth is enabled.
type Credential struct {
	Username string `json:"username"`
	Password string `json:"password"`
	Label    string `json:"label"`
}

// Settings holds runtime-configurable behavior for the mock server.
type Settings struct {
	// Auth settings
	AuthStrictCredentials bool         `json:"auth_strict_credentials"`
	Credentials           []Credential `json:"credentials"`
	TokenMode             string       `json:"token_mode"` // "static" or "dynamic"
	StaticToken           string       `json:"static_token"`
	TokenTTLMinutes       int          `json:"token_ttl_minutes"` // default 360 (6 hours)

	// Validation settings
	ValidationMode string `json:"validation_mode"` // "lenient" or "strict"
	DuplicateMode  string `json:"duplicate_mode"`  // "allow", "warn", "reject"

	// Simulation / Chaos settings
	DelayMS               int    `json:"delay_ms"`
	ForceNextDataExpired  bool   `json:"force_next_data_expired"`
	AuthSimulationMode    string `json:"auth_simulation_mode"` // "normal", "invalid_credentials", "server_error"
	DataSimulationMode    string `json:"data_simulation_mode"` // "normal", "expired_token", "invalid_token", "rate_limit", "server_error", "soft_fail"
	MaxLogsToKeep         int    `json:"max_logs_to_keep"`
	MaxDataRecordsToKeep  int    `json:"max_data_records_to_keep"`
}

// DefaultSettings returns sensible defaults compatible with KLHK_MOCK_SERVER.md.
func DefaultSettings() Settings {
	return Settings{
		AuthStrictCredentials: false,
		Credentials: []Credential{
			{Username: "user_stasiun", Password: "password_stasiun", Label: "Default Stasiun"},
		},
		TokenMode:            "static",
		StaticToken:          "MOCK-TOKEN-XYZ-12345",
		TokenTTLMinutes:      360,
		ValidationMode:       "lenient",
		DuplicateMode:        "warn",
		DelayMS:              0,
		ForceNextDataExpired: false,
		AuthSimulationMode:   "normal",
		DataSimulationMode:   "normal",
		MaxLogsToKeep:        1000,
		MaxDataRecordsToKeep: 5000,
	}
}

// TokenRecord tracks issued tokens so expiry and revocation can be managed.
type TokenRecord struct {
	ID        string    `json:"id"`
	Token     string    `json:"token"`
	Username  string    `json:"username"`
	Mode      string    `json:"mode"` // "static" or "dynamic"
	Status    string    `json:"status"` // "active", "expired", "revoked"
	IssuedAt  time.Time `json:"issued_at"`
	ExpiresAt time.Time `json:"expires_at"`
	LastUsed  time.Time `json:"last_used,omitempty"`
	HitCount  int       `json:"hit_count"`
}

// RequestLog captures every incoming HTTP call to /api/v1/*.
type RequestLog struct {
	ID           string            `json:"id"`
	Timestamp    time.Time         `json:"timestamp"`
	Method       string            `json:"method"`
	Endpoint     string            `json:"endpoint"`
	ClientIP     string            `json:"client_ip"`
	Headers      map[string]string `json:"headers"`
	RequestBody  string            `json:"request_body"`
	ResponseBody string            `json:"response_body"`
	HTTPStatus   int               `json:"http_status"`
	APIStatus    int               `json:"api_status"`
	Message      string            `json:"message"`
	IDStasiun    string            `json:"id_stasiun,omitempty"`
	Waktu        string            `json:"waktu,omitempty"`
	Username     string            `json:"username,omitempty"`
	LatencyMS    int64             `json:"latency_ms"`
	Simulated    bool              `json:"simulated"`
	SimReason    string            `json:"sim_reason,omitempty"`
	Issues       []ValidationIssue `json:"issues,omitempty"`
}

// ValidationIssue describes a warning or error found while checking a payload.
type ValidationIssue struct {
	Field    string `json:"field"`
	Severity string `json:"severity"` // "error" or "warning"
	Message  string `json:"message"`
}

// AQMSRecord stores an ingested AQMS payload along with metadata.
type AQMSRecord struct {
	ID          string            `json:"id"`
	ReceivedAt  time.Time         `json:"received_at"`
	IDStasiun   string            `json:"id_stasiun"`
	Waktu       string            `json:"waktu"`
	Payload     KlhkDataPayload   `json:"payload"`
	RawJSON     string            `json:"raw_json"`
	IsDuplicate bool              `json:"is_duplicate"`
	TokenID     string            `json:"token_id,omitempty"`
	ClientIP    string            `json:"client_ip"`
	Issues      []ValidationIssue `json:"issues,omitempty"`
}

// StationSummary aggregates data for a single id_stasiun.
type StationSummary struct {
	IDStasiun    string          `json:"id_stasiun"`
	TotalRecords int             `json:"total_records"`
	Duplicates   int             `json:"duplicates"`
	LastSeen     time.Time       `json:"last_seen"`
	LastWaktu    string          `json:"last_waktu"`
	Latest       KlhkDataPayload `json:"latest"`
}

// HourlyBucket is used for traffic charts on the overview dashboard.
type HourlyBucket struct {
	Label   string `json:"label"`
	Success int    `json:"success"`
	Errors  int    `json:"errors"`
	Auth    int    `json:"auth"`
	Data    int    `json:"data"`
}

// OverviewStats aggregates dashboard KPIs and charts.
type OverviewStats struct {
	TotalRequests  int              `json:"total_requests"`
	AuthRequests   int              `json:"auth_requests"`
	DataRequests   int              `json:"data_requests"`
	SuccessCount   int              `json:"success_count"`
	ErrorCount     int              `json:"error_count"`
	SuccessRate    float64          `json:"success_rate"`
	TotalRecords   int              `json:"total_records"`
	DuplicateCount int              `json:"duplicate_count"`
	ActiveStations int              `json:"active_stations"`
	ActiveTokens   int              `json:"active_tokens"`
	AvgLatencyMS   float64          `json:"avg_latency_ms"`
	TrafficBuckets []HourlyBucket   `json:"traffic_buckets"`
	RecentLogs     []RequestLog     `json:"recent_logs"`
	Stations       []StationSummary `json:"stations"`
	Settings       Settings         `json:"settings"`
}

// SSEEvent is broadcast to connected dashboard clients.
type SSEEvent struct {
	Type string      `json:"type"` // "log", "data", "token", "settings", "reset"
	Data interface{} `json:"data"`
}
