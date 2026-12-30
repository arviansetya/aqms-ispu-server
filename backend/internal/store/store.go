package store

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"mock-ispu/internal/model"
)

type persistedState struct {
	Settings model.Settings      `json:"settings"`
	Tokens   []model.TokenRecord `json:"tokens"`
	Logs     []model.RequestLog  `json:"logs"`
	Records  []model.AQMSRecord  `json:"records"`
}

// Store is a thread-safe, JSON-file-backed data store for logs, history, tokens, and settings.
type Store struct {
	mu       sync.RWMutex
	filePath string
	state    persistedState
}

func NewStore(filePath string) (*Store, error) {
	s := &Store{
		filePath: filePath,
		state: persistedState{
			Settings: model.DefaultSettings(),
			Tokens:   []model.TokenRecord{},
			Logs:     []model.RequestLog{},
			Records:  []model.AQMSRecord{},
		},
	}

	if err := os.MkdirAll(filepath.Dir(filePath), 0o755); err != nil {
		return nil, err
	}

	if data, err := os.ReadFile(filePath); err == nil && len(data) > 0 {
		var loaded persistedState
		if err := json.Unmarshal(data, &loaded); err == nil {
			// Ensure defaults for zero fields
			if loaded.Settings.StaticToken == "" {
				loaded.Settings.StaticToken = "MOCK-TOKEN-XYZ-12345"
			}
			if loaded.Settings.TokenMode == "" {
				loaded.Settings.TokenMode = "static"
			}
			if loaded.Settings.TokenTTLMinutes <= 0 {
				loaded.Settings.TokenTTLMinutes = 360
			}
			if loaded.Settings.ValidationMode == "" {
				loaded.Settings.ValidationMode = "lenient"
			}
			if loaded.Settings.DuplicateMode == "" {
				loaded.Settings.DuplicateMode = "warn"
			}
			if loaded.Settings.AuthSimulationMode == "" {
				loaded.Settings.AuthSimulationMode = "normal"
			}
			if loaded.Settings.DataSimulationMode == "" {
				loaded.Settings.DataSimulationMode = "normal"
			}
			if loaded.Settings.MaxLogsToKeep <= 0 {
				loaded.Settings.MaxLogsToKeep = 1000
			}
			if loaded.Settings.MaxDataRecordsToKeep <= 0 {
				loaded.Settings.MaxDataRecordsToKeep = 5000
			}
			s.state = loaded
		}
	}

	return s, nil
}

func (s *Store) saveLocked() error {
	data, err := json.MarshalIndent(s.state, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

func generateID(prefix string) string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%s_%d_%s", prefix, time.Now().UnixMilli(), hex.EncodeToString(b))
}

func generateToken() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return "MOCK-" + strings.ToUpper(hex.EncodeToString(b))
}

// GetSettings returns a copy of current runtime settings.
func (s *Store) GetSettings() model.Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cp := s.state.Settings
	cp.Credentials = append([]model.Credential(nil), s.state.Settings.Credentials...)
	return cp
}

// UpdateSettings saves new runtime settings.
func (s *Store) UpdateSettings(next model.Settings) model.Settings {
	s.mu.Lock()
	defer s.mu.Unlock()
	if next.StaticToken == "" {
		next.StaticToken = "MOCK-TOKEN-XYZ-12345"
	}
	if next.TokenMode != "static" && next.TokenMode != "dynamic" {
		next.TokenMode = "static"
	}
	if next.TokenTTLMinutes <= 0 {
		next.TokenTTLMinutes = 360
	}
	if next.ValidationMode != "lenient" && next.ValidationMode != "strict" {
		next.ValidationMode = "lenient"
	}
	if next.DuplicateMode != "allow" && next.DuplicateMode != "warn" && next.DuplicateMode != "reject" {
		next.DuplicateMode = "warn"
	}
	if next.AuthSimulationMode == "" {
		next.AuthSimulationMode = "normal"
	}
	if next.DataSimulationMode == "" {
		next.DataSimulationMode = "normal"
	}
	if next.DelayMS < 0 {
		next.DelayMS = 0
	}
	if next.DelayMS > 35000 {
		next.DelayMS = 35000
	}
	if next.MaxLogsToKeep <= 0 {
		next.MaxLogsToKeep = 1000
	}
	if next.MaxDataRecordsToKeep <= 0 {
		next.MaxDataRecordsToKeep = 5000
	}
	s.state.Settings = next
	_ = s.saveLocked()
	return next
}

// ConsumeForceNextDataExpired atomically checks and resets the one-shot expired flag.
func (s *Store) ConsumeForceNextDataExpired() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.state.Settings.ForceNextDataExpired {
		s.state.Settings.ForceNextDataExpired = false
		_ = s.saveLocked()
		return true
	}
	return false
}

// IssueToken creates or refreshes a token record.
func (s *Store) IssueToken(username string) model.TokenRecord {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now()
	ttl := time.Duration(s.state.Settings.TokenTTLMinutes) * time.Minute
	expiresAt := now.Add(ttl)

	mode := s.state.Settings.TokenMode
	var tokVal string
	if mode == "static" {
		tokVal = s.state.Settings.StaticToken
		// If static token record already exists and is active, update its expiry & issued_at
		for i := range s.state.Tokens {
			if s.state.Tokens[i].Token == tokVal && s.state.Tokens[i].Mode == "static" {
				s.state.Tokens[i].Username = username
				s.state.Tokens[i].Status = "active"
				s.state.Tokens[i].IssuedAt = now
				s.state.Tokens[i].ExpiresAt = expiresAt
				_ = s.saveLocked()
				return s.state.Tokens[i]
			}
		}
	} else {
		tokVal = generateToken()
	}

	rec := model.TokenRecord{
		ID:        generateID("tok"),
		Token:     tokVal,
		Username:  username,
		Mode:      mode,
		Status:    "active",
		IssuedAt:  now,
		ExpiresAt: expiresAt,
		HitCount:  0,
	}
	s.state.Tokens = append([]model.TokenRecord{rec}, s.state.Tokens...)
	if len(s.state.Tokens) > 100 {
		s.state.Tokens = s.state.Tokens[:100]
	}
	_ = s.saveLocked()
	return rec
}

// ValidateToken checks bearer token validity and updates HitCount/LastUsed.
// Returns (record, reason) where reason is "" (valid), "missing", "invalid", "expired", or "revoked".
func (s *Store) ValidateToken(token string) (*model.TokenRecord, string) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if token == "" {
		return nil, "missing"
	}

	now := time.Now()
	for i := range s.state.Tokens {
		if s.state.Tokens[i].Token == token {
			rec := &s.state.Tokens[i]
			if rec.Status == "revoked" {
				return rec, "revoked"
			}
			if rec.Status == "expired" || now.After(rec.ExpiresAt) {
				rec.Status = "expired"
				_ = s.saveLocked()
				return rec, "expired"
			}
			rec.HitCount++
			rec.LastUsed = now
			_ = s.saveLocked()
			cp := *rec
			return &cp, ""
		}
	}

	// Backward compatibility: if token matches static token even before /auth was called in this session
	if s.state.Settings.TokenMode == "static" && token == s.state.Settings.StaticToken {
		rec := model.TokenRecord{
			ID:        generateID("tok"),
			Token:     token,
			Username:  "(pre-configured static)",
			Mode:      "static",
			Status:    "active",
			IssuedAt:  now,
			ExpiresAt: now.Add(time.Duration(s.state.Settings.TokenTTLMinutes) * time.Minute),
			LastUsed:  now,
			HitCount:  1,
		}
		s.state.Tokens = append([]model.TokenRecord{rec}, s.state.Tokens...)
		_ = s.saveLocked()
		return &rec, ""
	}

	return nil, "invalid"
}

func (s *Store) ListTokens() []model.TokenRecord {
	s.mu.RLock()
	defer s.mu.RUnlock()
	now := time.Now()
	out := make([]model.TokenRecord, len(s.state.Tokens))
	copy(out, s.state.Tokens)
	for i := range out {
		if out[i].Status == "active" && now.After(out[i].ExpiresAt) {
			out[i].Status = "expired"
		}
	}
	return out
}

func (s *Store) UpdateTokenStatus(id, status string) (*model.TokenRecord, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.state.Tokens {
		if s.state.Tokens[i].ID == id {
			s.state.Tokens[i].Status = status
			if status == "expired" {
				s.state.Tokens[i].ExpiresAt = time.Now().Add(-1 * time.Second)
			}
			_ = s.saveLocked()
			cp := s.state.Tokens[i]
			return &cp, true
		}
	}
	return nil, false
}

// AddLog records a request log entry.
func (s *Store) AddLog(entry model.RequestLog) model.RequestLog {
	s.mu.Lock()
	defer s.mu.Unlock()
	if entry.ID == "" {
		entry.ID = generateID("log")
	}
	if entry.Timestamp.IsZero() {
		entry.Timestamp = time.Now()
	}
	s.state.Logs = append([]model.RequestLog{entry}, s.state.Logs...)
	max := s.state.Settings.MaxLogsToKeep
	if max <= 0 {
		max = 1000
	}
	if len(s.state.Logs) > max {
		s.state.Logs = s.state.Logs[:max]
	}
	_ = s.saveLocked()
	return entry
}

// HasDuplicate checks whether (id_stasiun, waktu) already exists in Records.
func (s *Store) HasDuplicate(idStasiun, waktu string) bool {
	if idStasiun == "" || waktu == "" {
		return false
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, r := range s.state.Records {
		if r.IDStasiun == idStasiun && r.Waktu == waktu {
			return true
		}
	}
	return false
}

// AddRecord saves an ingested AQMS reading.
func (s *Store) AddRecord(rec model.AQMSRecord) model.AQMSRecord {
	s.mu.Lock()
	defer s.mu.Unlock()
	if rec.ID == "" {
		rec.ID = generateID("rec")
	}
	if rec.ReceivedAt.IsZero() {
		rec.ReceivedAt = time.Now()
	}
	s.state.Records = append([]model.AQMSRecord{rec}, s.state.Records...)
	max := s.state.Settings.MaxDataRecordsToKeep
	if max <= 0 {
		max = 5000
	}
	if len(s.state.Records) > max {
		s.state.Records = s.state.Records[:max]
	}
	_ = s.saveLocked()
	return rec
}

// AddRecordAtomic checks duplicate (id_stasiun, waktu) and stores the record under a single write lock.
// If rejectIfDup is true and a duplicate exists, the record is not stored and (nil, true) is returned.
func (s *Store) AddRecordAtomic(rec model.AQMSRecord, rejectIfDup bool) (*model.AQMSRecord, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	isDup := false
	if rec.IDStasiun != "" && rec.Waktu != "" {
		for _, r := range s.state.Records {
			if r.IDStasiun == rec.IDStasiun && r.Waktu == rec.Waktu {
				isDup = true
				break
			}
		}
	}

	if isDup && rejectIfDup {
		return nil, true
	}

	rec.IsDuplicate = isDup
	if rec.ID == "" {
		rec.ID = generateID("rec")
	}
	if rec.ReceivedAt.IsZero() {
		rec.ReceivedAt = time.Now()
	}
	s.state.Records = append([]model.AQMSRecord{rec}, s.state.Records...)
	max := s.state.Settings.MaxDataRecordsToKeep
	if max <= 0 {
		max = 5000
	}
	if len(s.state.Records) > max {
		s.state.Records = s.state.Records[:max]
	}
	_ = s.saveLocked()
	cp := rec
	return &cp, isDup
}

// QueryLogs returns filtered & paginated request logs.
type LogFilter struct {
	Endpoint string
	Status   string // "success", "error", or numeric like "401"
	Stasiun  string
	Query    string
	Page     int
	Limit    int
}

func (s *Store) QueryLogs(f LogFilter) ([]model.RequestLog, int) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if f.Page <= 0 {
		f.Page = 1
	}
	if f.Limit <= 0 || f.Limit > 200 {
		f.Limit = 25
	}

	q := strings.ToLower(strings.TrimSpace(f.Query))
	st := strings.ToLower(strings.TrimSpace(f.Stasiun))

	var matched []model.RequestLog
	for _, l := range s.state.Logs {
		if f.Endpoint != "" && !strings.Contains(l.Endpoint, f.Endpoint) {
			continue
		}
		if f.Status != "" {
			switch f.Status {
			case "success":
				if l.APIStatus != 1 {
					continue
				}
			case "error":
				if l.APIStatus == 1 {
					continue
				}
			default:
				if fmt.Sprintf("%d", l.HTTPStatus) != f.Status {
					continue
				}
			}
		}
		if st != "" && strings.ToLower(l.IDStasiun) != st {
			continue
		}
		if q != "" {
			blob := strings.ToLower(l.Endpoint + " " + l.Message + " " + l.IDStasiun + " " + l.Username + " " + l.Waktu + " " + l.RequestBody)
			if !strings.Contains(blob, q) {
				continue
			}
		}
		matched = append(matched, l)
	}

	total := len(matched)
	start := (f.Page - 1) * f.Limit
	if start >= total {
		return []model.RequestLog{}, total
	}
	end := start + f.Limit
	if end > total {
		end = total
	}
	return matched[start:end], total
}

func (s *Store) GetLog(id string) (*model.RequestLog, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, l := range s.state.Logs {
		if l.ID == id {
			cp := l
			return &cp, true
		}
	}
	return nil, false
}

func (s *Store) ClearLogs() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.state.Logs = []model.RequestLog{}
	_ = s.saveLocked()
}

// DataFilter filters AQMS ingested readings.
type DataFilter struct {
	Stasiun string
	Query   string
	From    string
	To      string
	Page    int
	Limit   int
}

func (s *Store) QueryRecords(f DataFilter) ([]model.AQMSRecord, int) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if f.Page <= 0 {
		f.Page = 1
	}
	if f.Limit <= 0 || f.Limit > 5000 {
		f.Limit = 25
	}

	q := strings.ToLower(strings.TrimSpace(f.Query))
	st := strings.ToLower(strings.TrimSpace(f.Stasiun))

	var matched []model.AQMSRecord
	for _, r := range s.state.Records {
		if st != "" && strings.ToLower(r.IDStasiun) != st {
			continue
		}
		if f.From != "" && r.Waktu != "" && r.Waktu < f.From {
			continue
		}
		if f.To != "" && r.Waktu != "" && r.Waktu > f.To {
			continue
		}
		if q != "" {
			blob := strings.ToLower(r.IDStasiun + " " + r.Waktu + " " + r.RawJSON)
			if !strings.Contains(blob, q) {
				continue
			}
		}
		matched = append(matched, r)
	}

	total := len(matched)
	start := (f.Page - 1) * f.Limit
	if start >= total {
		return []model.AQMSRecord{}, total
	}
	end := start + f.Limit
	if end > total {
		end = total
	}
	return matched[start:end], total
}

func (s *Store) ClearRecords() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.state.Records = []model.AQMSRecord{}
	_ = s.saveLocked()
}

func (s *Store) listStationsLocked() []model.StationSummary {
	m := make(map[string]*model.StationSummary)
	for _, r := range s.state.Records {
		key := r.IDStasiun
		if key == "" {
			key = "(unknown)"
		}
		sum, ok := m[key]
		if !ok {
			sum = &model.StationSummary{
				IDStasiun: key,
				LastSeen:  r.ReceivedAt,
				LastWaktu: r.Waktu,
				Latest:    r.Payload,
			}
			m[key] = sum
		}
		sum.TotalRecords++
		if r.IsDuplicate {
			sum.Duplicates++
		}
		if r.ReceivedAt.After(sum.LastSeen) {
			sum.LastSeen = r.ReceivedAt
			sum.LastWaktu = r.Waktu
			sum.Latest = r.Payload
		}
	}

	out := make([]model.StationSummary, 0, len(m))
	for _, v := range m {
		out = append(out, *v)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].LastSeen.After(out[j].LastSeen)
	})
	return out
}

func (s *Store) ListStations() []model.StationSummary {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.listStationsLocked()
}

// GetOverview computes dashboard metrics, hourly traffic buckets, and recent activity.
func (s *Store) GetOverview() model.OverviewStats {
	s.mu.RLock()
	defer s.mu.RUnlock()

	now := time.Now()
	stats := model.OverviewStats{
		TotalRequests: len(s.state.Logs),
		TotalRecords:  len(s.state.Records),
		Settings:      s.state.Settings,
	}

	var latencySum int64
	for _, l := range s.state.Logs {
		if strings.Contains(l.Endpoint, "/auth") {
			stats.AuthRequests++
		} else if strings.Contains(l.Endpoint, "/aqmdata") {
			stats.DataRequests++
		}
		if l.APIStatus == 1 {
			stats.SuccessCount++
		} else {
			stats.ErrorCount++
		}
		latencySum += l.LatencyMS
	}

	if stats.TotalRequests > 0 {
		stats.SuccessRate = float64(stats.SuccessCount) / float64(stats.TotalRequests) * 100
		stats.AvgLatencyMS = float64(latencySum) / float64(stats.TotalRequests)
	}

	for _, r := range s.state.Records {
		if r.IsDuplicate {
			stats.DuplicateCount++
		}
	}

	for _, t := range s.state.Tokens {
		if t.Status == "active" && now.Before(t.ExpiresAt) {
			stats.ActiveTokens++
		}
	}

	stations := s.listStationsLocked()
	stats.ActiveStations = len(stations)
	stats.Stations = stations

	// Build last 12 hours traffic buckets
	buckets := make([]model.HourlyBucket, 12)
	bucketMap := make(map[string]int, 12)
	for i := 11; i >= 0; i-- {
		t := now.Add(-time.Duration(i) * time.Hour)
		key := t.Format("2006-01-02 15")
		label := t.Format("15:00")
		idx := 11 - i
		buckets[idx] = model.HourlyBucket{Label: label}
		bucketMap[key] = idx
	}
	for _, l := range s.state.Logs {
		key := l.Timestamp.Format("2006-01-02 15")
		if idx, ok := bucketMap[key]; ok {
			if l.APIStatus == 1 {
				buckets[idx].Success++
			} else {
				buckets[idx].Errors++
			}
			if strings.Contains(l.Endpoint, "/auth") {
				buckets[idx].Auth++
			} else if strings.Contains(l.Endpoint, "/aqmdata") {
				buckets[idx].Data++
			}
		}
	}
	stats.TrafficBuckets = buckets

	limit := 10
	if len(s.state.Logs) < limit {
		limit = len(s.state.Logs)
	}
	stats.RecentLogs = make([]model.RequestLog, limit)
	copy(stats.RecentLogs, s.state.Logs[:limit])

	return stats
}
