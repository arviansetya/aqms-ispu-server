package handler

import (
	"fmt"
	"time"

	"mock-ispu/internal/model"
)

// ValidatePayload inspects raw JSON map and typed KlhkDataPayload for compliance issues.
func ValidatePayload(raw map[string]interface{}, p model.KlhkDataPayload, strict bool) ([]model.ValidationIssue, bool) {
	var issues []model.ValidationIssue
	hasError := false

	add := func(field, severity, msg string) {
		issues = append(issues, model.ValidationIssue{
			Field:    field,
			Severity: severity,
			Message:  msg,
		})
		if severity == "error" {
			hasError = true
		}
	}

	// Required string fields
	if p.IDStasiun == "" {
		sev := "warning"
		if strict {
			sev = "error"
		}
		add("id_stasiun", sev, "Field 'id_stasiun' kosong atau tidak dikirim")
	}

	if p.Waktu == "" {
		sev := "warning"
		if strict {
			sev = "error"
		}
		add("waktu", sev, "Field 'waktu' kosong atau tidak dikirim")
	} else {
		if _, err := time.Parse("2006-01-02 15:04:05", p.Waktu); err != nil {
			sev := "warning"
			if strict {
				sev = "error"
			}
			add("waktu", sev, fmt.Sprintf("Format 'waktu' (%s) tidak sesuai yyyy-MM-dd HH:mm:ss", p.Waktu))
		}
	}

	// Check stat_* fields are 0 or 1
	stats := map[string]int{
		"stat_pm10": p.StatPM10,
		"stat_pm25": p.StatPM25,
		"stat_so2":  p.StatSO2,
		"stat_co":   p.StatCO,
		"stat_o3":   p.StatO3,
		"stat_no2":  p.StatNO2,
		"stat_hc":   p.StatHC,
	}
	for k, v := range stats {
		if v != 0 && v != 1 {
			sev := "warning"
			if strict {
				sev = "error"
			}
			add(k, sev, fmt.Sprintf("Nilai '%s' harus 0 atau 1 (diterima: %d)", k, v))
		}
	}

	// Non-negative sensor checks
	nonNeg := map[string]float64{
		"pm10":           p.PM10,
		"pm25":           p.PM25,
		"so2":            p.SO2,
		"co":             p.CO,
		"o3":             p.O3,
		"no2":            p.NO2,
		"hc":             p.HC,
		"ws":             p.WS,
		"humidity":       p.Humidity,
		"pressure":       p.Pressure,
		"sr":             p.SR,
		"rain_intensity": p.RainIntensity,
	}
	for k, v := range nonNeg {
		if v < 0 {
			sev := "warning"
			if strict {
				sev = "error"
			}
			add(k, sev, fmt.Sprintf("Nilai '%s' negatif (%.2f)", k, v))
		}
	}

	if p.WD < 0 || p.WD > 360 {
		add("wd", "warning", fmt.Sprintf("Nilai wind direction 'wd' di luar rentang 0-360 (%.2f)", p.WD))
	}
	if p.Humidity > 100 {
		add("humidity", "warning", fmt.Sprintf("Nilai 'humidity' melebihi 100%% (%.2f)", p.Humidity))
	}

	// Check missing expected keys in strict mode
	if strict {
		expected := []string{
			"pm10", "pm25", "so2", "co", "o3", "no2", "hc",
			"ws", "wd", "humidity", "temperature", "pressure", "sr", "rain_intensity",
		}
		for _, k := range expected {
			if _, ok := raw[k]; !ok {
				add(k, "warning", fmt.Sprintf("Field '%s' tidak ada pada payload", k))
			}
		}
	}

	return issues, hasError
}
