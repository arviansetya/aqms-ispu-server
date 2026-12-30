# Mock KLHK / ISPU Server

Dokumentasi spesifikasi, konfigurasi, aturan, dan alur kerja **Mock Server KLHK / ISPU** berdasarkan implementasi yang ada di project **HAWA AQMS**. Dokumen ini disiapkan sebagai acuan untuk memisahkan mock server ke repository mandiri.

## 1. Sumber Referensi di Project Asal

- Mock server: `cmd/klhk-mock/main.go`
- Kontrak payload & client logic: `internal/modules/ispu/service/klhk.go`
- Model konfigurasi & log: `internal/modules/ispu/model/klhk.go`
- Worker pengirim data: `internal/modules/ispu/worker/klhk_sender.go`
- Handler konfigurasi: `internal/modules/ispu/transport/http/klhk_handler.go`

## 2. Tech Stack & Konfigurasi Dasar

- **Bahasa**: Go `1.23.1`
- **Framework**: `github.com/labstack/echo/v4` (`v4.13.4`)
- **Middleware**: `middleware.Logger()` dan `middleware.Recover()`
- **Port / Base URL**: `:8081` (`http://localhost:8081`)
- **Prefix Route**: `/api/v1`
- **Token Mock (hardcoded)**: `MOCK-TOKEN-XYZ-12345`

> **Catatan**: Mock server saat ini belum menggunakan file konfigurasi eksternal, environment variable, maupun database. Semua nilai masih di-hardcode di `cmd/klhk-mock/main.go`.

### Perbandingan URL Produksi vs Mock

| Konfigurasi | Default (Produksi KLHK) | Mock Server |
|---|---|---|
| `auth_url` | `https://ispu.menlhk.go.id/api/v1/auth` | `http://localhost:8081/api/v1/auth` |
| `data_url` | `https://ispu.menlhk.go.id/api/v1/aqmdata` | `http://localhost:8081/api/v1/aqmdata` |
| `interval_minute` | `60` | bebas (mis. `1` untuk testing cepat) |
| `timezone` | `Asia/Jakarta` | `Asia/Jakarta` |

## 3. Flow Integrasi (HAWA AQMS ↔ Mock Server)

```text
[HAWA AQMS]                                [Mock KLHK Server (:8081)]
     |                                                 |
     |--- 1. Cek cache token di DB                     |
     |       (valid 6 jam, buffer 5 menit)             |
     |                                                 |
     |--- 2. POST /api/v1/auth ----------------------->|
     |       { "username": "...", "password": "..." }  |
     |<-- 200 OK { status: 1, token: "MOCK-TOKEN..." }-|
     |                                                 |
     |--- 3. POST /api/v1/aqmdata -------------------->|
     |       Header: Authorization: Bearer <token>     |
     |       Body: KlhkDataPayload (JSON)              |
     |                                                 |
     |       [Validasi Bearer Token & JSON payload]    |
     |       [Log pretty JSON ke console]              |
     |<-- 200 OK { status: 1, message, waktu } --------|
     |                                                 |
     |--- (Opsional) Jika error mengandung kata:       |
     |    "Token Kadaluwarsa" / "kadaluwarsa" /        |
     |    "expired" -> hapus token cache,              |
     |    re-auth ke /api/v1/auth, lalu retry 1x       |
```

## 4. Spesifikasi Endpoint

### 4.1 Autentikasi

- **Endpoint**: `POST /api/v1/auth`
- **Content-Type**: `application/json`

**Request Body:**

```json
{
  "username": "user_stasiun",
  "password": "password_stasiun"
}
```

**Response Sukses (`200 OK`):**

```json
{
  "status": 1,
  "message": "Autentikasi BERHASIL",
  "token": "MOCK-TOKEN-XYZ-12345"
}
```

**Response Gagal (`400 Bad Request` — payload invalid):**

```json
{
  "status": 0,
  "message": "Invalid request payload",
  "token": ""
}
```

**Aturan saat ini:**

- Tidak mengecek nilai `username` / `password`.
- Selama payload JSON valid (bisa di-bind), selalu mengembalikan `status: 1` dan token `MOCK-TOKEN-XYZ-12345`.

---

### 4.2 Kirim Data AQMS

- **Endpoint**: `POST /api/v1/aqmdata`
- **Headers Wajib**:
  - `Content-Type: application/json`
  - `Authorization: Bearer MOCK-TOKEN-XYZ-12345`

**Request Body (`KlhkDataPayload`):**

```json
{
  "id_stasiun": "STASIUN_01",
  "waktu": "2026-12-29 10:00:00",
  "pm10": 45.2,
  "pm25": 22.1,
  "so2": 10.5,
  "co": 1.2,
  "o3": 30.0,
  "no2": 15.4,
  "hc": 0.0,
  "ws": 2.5,
  "wd": 180.0,
  "stat_pm10": 1,
  "stat_pm25": 1,
  "stat_so2": 1,
  "stat_co": 1,
  "stat_o3": 1,
  "stat_no2": 1,
  "stat_hc": 0,
  "humidity": 65.0,
  "temperature": 29.5,
  "pressure": 1012.3,
  "sr": 500.0,
  "rain_intensity": 0.0
}
```

**Detail Field Payload (sesuai client HAWA AQMS):**

| Field | Tipe | Keterangan |
|---|---|---|
| `id_stasiun` | `string` | ID stasiun dari konfigurasi |
| `waktu` | `string` | Format `yyyy-MM-dd HH:mm:ss` |
| `pm10`, `pm25`, `so2`, `co`, `o3`, `no2`, `hc` | `float64` | Nilai rata-rata parameter polutan |
| `stat_pm10`, `stat_pm25`, `stat_so2`, `stat_co`, `stat_o3`, `stat_no2`, `stat_hc` | `int` | `1` jika parameter tersedia, `0` jika tidak |
| `ws`, `wd` | `float64` | Wind speed & wind direction |
| `humidity`, `temperature`, `pressure`, `sr`, `rain_intensity` | `float64` | Parameter meteorologi |

**Response Sukses (`200 OK`):**

```json
{
  "status": 1,
  "message": "Data berhasil diterima oleh Server Mock KLHK",
  "waktu": "2026-12-29 10:00:00"
}
```

**Response Unauthorized (`401 Unauthorized`):**

```json
{
  "status": 0,
  "message": "Token tidak valid atau kosong",
  "waktu": ""
}
```

**Response Gagal (`400 Bad Request` — payload invalid):**

```json
{
  "status": 0,
  "message": "Payload tidak sesuai format",
  "waktu": ""
}
```

**Aturan saat ini:**

- Header `Authorization` wajib persis bernilai `Bearer MOCK-TOKEN-XYZ-12345`.
- Payload di-bind ke `map[string]interface{}` (belum ada validasi ketat tipe data, field wajib, maupun rentang nilai).
- Mengambil `id_stasiun` dan `waktu` untuk log serta mengembalikan `waktu` di response.
- Mencetak seluruh payload JSON dalam format *pretty-print* ke console log.

## 5. Aturan Penting di Sisi Client (HAWA AQMS)

1. **Indikator sukses** ditentukan oleh field JSON `status == 1` (bukan hanya HTTP status code).
2. **Cache token**: client menyimpan token selama **6 jam** dan memakai ulang selama masih tersisa > 5 menit.
3. **Auto re-auth & retry 1x**: jika response `POST /api/v1/aqmdata` memiliki `status != 1` dan `message` mengandung salah satu substring berikut:
   - `"Token Kadaluwarsa"`
   - `"kadaluwarsa"`
   - `"expired"`
   maka client akan mengosongkan cache token, memanggil ulang `/api/v1/auth`, lalu mengulang pengiriman data **1 kali**.
4. **Timeout HTTP client**: `30 detik` untuk `/api/v1/aqmdata`.
5. **Jadwal worker**: cron mengecek setiap menit (`* * * * *`), dan mengirim data jika belum pernah terkirim atau `now - lastSent >= interval_minute - 1 menit`.
6. **Alias parameter PM2.5**: di client, parameter bernama `"PM2.5"` atau `"PM25"` keduanya dipetakan ke field JSON `pm25`.
7. **Test Connection**: memaksa panggilan ulang `POST /api/v1/auth` tanpa memakai token cache; jika gagal, token cache dihapus.

## 6. Catatan Kepatuhan terhadap Panduan Buku KLHK

Secara struktur dasar, endpoint (`/api/v1/auth` & `/api/v1/aqmdata`), skema autentikasi `Bearer` token, serta nama field JSON payload di client HAWA AQMS mengikuti pola integrasi API ISPU KLHK. Namun, **mock server** yang ada saat ini masih disederhanakan untuk kebutuhan development:

- Belum memvalidasi `username` / `password` asli.
- Menggunakan token statis (belum punya TTL / expired dinamis).
- Belum memvalidasi kelengkapan field wajib, tipe data, format tanggal `waktu`, maupun rentang nilai sensor.
- Belum memvalidasi duplikasi `waktu` per `id_stasiun` atau menyimpan data ke database.
- Belum ada rate limiting / simulasi skenario error dari panduan resmi KLHK.

> **Saran**: Sebelum dipakai untuk uji kepatuhan penuh di repo baru, verifikasi kembali detail validasi, kode error, dan aturan bisnis terhadap dokumen/buku panduan API KLHK versi terbaru yang kamu pegang (karena file panduan resminya tidak ada di dalam repository ini).

## 7. Cara Menjalankan (Di Repo Asal)

```bash
go run cmd/klhk-mock/main.go
```

Server aktif di `http://localhost:8081`.

## 8. Contoh Kode Utama (`main.go`)

```go
package main

import (
	"encoding/json"
	"log"
	"net/http"

	"github.com/labstack/echo/v4"
	"github.com/labstack/echo/v4/middleware"
)

type AuthRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type AuthResponse struct {
	Status  int    `json:"status"`
	Message string `json:"message"`
	Token   string `json:"token"`
}

type DataResponse struct {
	Status  int    `json:"status"`
	Message string `json:"message"`
	Waktu   string `json:"waktu"`
}

func main() {
	e := echo.New()
	e.Use(middleware.Logger())
	e.Use(middleware.Recover())

	v1 := e.Group("/api/v1")

	v1.POST("/auth", func(c echo.Context) error {
		var req AuthRequest
		if err := c.Bind(&req); err != nil {
			return c.JSON(http.StatusBadRequest, AuthResponse{
				Status:  0,
				Message: "Invalid request payload",
			})
		}

		log.Printf("Received auth request for user: %s", req.Username)
		return c.JSON(http.StatusOK, AuthResponse{
			Status:  1,
			Message: "Autentikasi BERHASIL",
			Token:   "MOCK-TOKEN-XYZ-12345",
		})
	})

	v1.POST("/aqmdata", func(c echo.Context) error {
		authHeader := c.Request().Header.Get("Authorization")
		if authHeader == "" || authHeader != "Bearer MOCK-TOKEN-XYZ-12345" {
			log.Printf("Unauthorized request with token: %s", authHeader)
			return c.JSON(http.StatusUnauthorized, DataResponse{
				Status:  0,
				Message: "Token tidak valid atau kosong",
			})
		}

		var raw map[string]interface{}
		if err := c.Bind(&raw); err != nil {
			return c.JSON(http.StatusBadRequest, DataResponse{
				Status:  0,
				Message: "Payload tidak sesuai format",
			})
		}

		idStasiun, _ := raw["id_stasiun"].(string)
		waktu, _ := raw["waktu"].(string)

		log.Printf("Received data payload from stasiun %s at waktu %s", idStasiun, waktu)
		prettyJSON, _ := json.MarshalIndent(raw, "", "  ")
		log.Printf("==== FULL JSON PAYLOAD DARI SERVER ====\n%s\n=======================================", string(prettyJSON))

		return c.JSON(http.StatusOK, DataResponse{
			Status:  1,
			Message: "Data berhasil diterima oleh Server Mock KLHK",
			Waktu:   waktu,
		})
	})

	log.Println("Starting Mock KLHK Server on http://localhost:8081")
	e.Logger.Fatal(e.Start(":8081"))
}
```
