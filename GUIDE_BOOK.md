# Guide Book — Mock KLHK / ISPU Server

Panduan lengkap penggunaan **Mock KLHK / ISPU Server** dan tata cara integrasi dari client / software **AQMS** (khususnya **HAWA AQMS**).

---

## Daftar Isi

1. [Gambaran Umum & Arsitektur](#1-gambaran-umum--arsitektur)
2. [URL Penting & Konfigurasi Client](#2-url-penting--konfigurasi-client)
3. [Alur Integrasi AQMS ↔ Mock Server](#3-alur-integrasi-aqms--mock-server)
4. [Spesifikasi API (Kontrak Integrasi)](#4-spesifikasi-api-kontrak-integrasi)
5. [Aturan Penting Sisi Client (HAWA AQMS)](#5-aturan-penting-sisi-client-hawa-aqms)
6. [Contoh Integrasi (cURL, PowerShell, Go, Python)](#6-contoh-integrasi-curl-powershell-go-python)
7. [Panduan Penggunaan Dashboard (Frontend)](#7-panduan-penggunaan-dashboard-frontend)
8. [Skenario Testing yang Direkomendasikan](#8-skenario-testing-yang-direkomendasikan)
9. [Troubleshooting Umum](#9-troubleshooting-umum)

---

## 1. Gambaran Umum & Arsitektur

Mock server ini menggantikan sementara server produksi **ISPU KLHK** (`https://ispu.menlhk.go.id`) agar pengembangan, debugging, dan uji integrasi pengiriman data dari software **AQMS** bisa dilakukan secara aman, cepat, dan terpantau.

```text
+--------------------+         HTTP JSON          +-----------------------------+
|  HAWA AQMS /       | -------------------------> |  Mock KLHK / ISPU Server    |
|  Software AQMS     |   POST /api/v1/auth        |  (Go + Echo v4, Port :8081) |
|                    |   POST /api/v1/aqmdata     |                             |
|                    | <------------------------- |  - Validasi Token & Payload |
+--------------------+   { status, message, ... } |  - Deteksi Duplikat         |
                                                  |  - Simulasi Error & Delay   |
                                                  |  - Store: mock_klhk.json    |
                                                  +--------------+--------------+
                                                                 |
                                                   SSE Live Stream (/admin/api/stream)
                                                                 v
                                                  +-----------------------------+
                                                  |  Dashboard Web (React FE)   |
                                                  |  Logs, History, Stations,   |
                                                  |  Tokens, Chaos Simulator    |
                                                  +-----------------------------+
```

Semua log request, riwayat data sensor, token, dan pengaturan disimpan otomatis ke file lokal:
- `backend/data/mock_klhk.json`

---

## 2. URL Penting & Konfigurasi Client

| Keperluan | URL (Local) |
|---|---|
| **Dashboard Web (FE - 1 Server)** | `http://localhost:8081` |
| **Dashboard Web (FE - Dev Mode)** | `http://localhost:5173` |
| **Health Check** | `http://localhost:8081/health` |
| **Endpoint Auth (`auth_url`)** | `http://localhost:8081/api/v1/auth` |
| **Endpoint Data (`data_url`)** | `http://localhost:8081/api/v1/aqmdata` |
| **Export History CSV** | `http://localhost:8081/admin/api/data/export?format=csv` |
| **Export History JSON** | `http://localhost:8081/admin/api/data/export?format=json` |

### Perbandingan Konfigurasi di HAWA AQMS

| Field Config | Produksi KLHK | Mock Server |
|---|---|---|
| `auth_url` | `https://ispu.menlhk.go.id/api/v1/auth` | `http://localhost:8081/api/v1/auth` |
| `data_url` | `https://ispu.menlhk.go.id/api/v1/aqmdata` | `http://localhost:8081/api/v1/aqmdata` |
| `interval_minute` | `60` | `1` (direkomendasikan untuk testing cepat) |
| `timezone` | `Asia/Jakarta` | `Asia/Jakarta` |
| `username` | akun stasiun resmi | bebas (default mode non-strict) atau `user_stasiun` |
| `password` | password resmi | bebas (default mode non-strict) atau `password_stasiun` |

> **Akses dari komputer / perangkat AQMS lain di jaringan LAN:**
> Ganti `localhost` dengan **IP Address** komputer tempat mock server berjalan, contoh:
> `http://192.168.1.50:8081/api/v1/auth` dan `http://192.168.1.50:8081/api/v1/aqmdata`.
> Pastikan port `8081` diizinkan di Windows Firewall.

> **Jika port `8081` bentrok:**
> Jalankan backend dengan environment variable `PORT=8082`, lalu sesuaikan URL client ke `:8082`.

---

## 3. Alur Integrasi AQMS ↔ Mock Server

```text
[Client / HAWA AQMS]                       [Mock KLHK Server (:8081)]
         |                                            |
         |--- 1. Cek cache token lokal                |
         |       (valid 6 jam, buffer 5 menit)        |
         |                                            |
         |--- 2. POST /api/v1/auth ------------------>|
         |       { "username": "...", "password": ...}|
         |<-- 200 OK { status: 1, token: "..." } -----|
         |                                            |
         |--- 3. POST /api/v1/aqmdata --------------->|
         |       Header: Authorization: Bearer <tok>  |
         |       Body: KlhkDataPayload (JSON)         |
         |                                            |
         |       [Validasi Token, Payload, Duplikat]  |
         |       [Simpan ke Logs & Data History]      |
         |       [Broadcast ke Dashboard via SSE]     |
         |<-- 200 OK { status: 1, message, waktu } ---|
         |                                            |
         |--- 4. Jika status != 1 & message berisi:   |
         |       "Token Kadaluwarsa" / "kadaluwarsa"  |
         |       / "expired":                         |
         |       -> hapus cache token                 |
         |       -> panggil ulang /api/v1/auth        |
         |       -> retry POST /api/v1/aqmdata (1x)   |
```

---

## 4. Spesifikasi API (Kontrak Integrasi)

### 4.1 Autentikasi — `POST /api/v1/auth`

- **Header wajib**: `Content-Type: application/json`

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
*(Pada mode **Dynamic Token**, nilai `token` akan di-generate unik dengan prefix `MOCK-`.)*

**Response Gagal (`400 Bad Request` / `401 Unauthorized`):**
```json
{
  "status": 0,
  "message": "Username atau password tidak valid",
  "token": ""
}
```

---

### 4.2 Kirim Data Sensor — `POST /api/v1/aqmdata`

- **Header wajib**:
  - `Content-Type: application/json`
  - `Authorization: Bearer <token>`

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

**Tabel Referensi Field:**

| Field | Tipe | Aturan Validasi | Keterangan |
|---|---|---|---|
| `id_stasiun` | `string` | Wajib (error di mode `strict`) | ID stasiun pengirim |
| `waktu` | `string` | Format `yyyy-MM-dd HH:mm:ss` | Waktu pengukuran data |
| `pm10`, `pm25`, `so2`, `co`, `o3`, `no2`, `hc` | `float64` | ≥ 0 | Nilai rata-rata parameter polutan |
| `stat_pm10`, `stat_pm25`, `stat_so2`, `stat_co`, `stat_o3`, `stat_no2`, `stat_hc` | `int` | `0` atau `1` | `1` = sensor tersedia, `0` = tidak tersedia |
| `ws` | `float64` | ≥ 0 | Wind speed (kecepatan angin) |
| `wd` | `float64` | `0` – `360` | Wind direction (arah angin) |
| `humidity` | `float64` | `0` – `100` | Kelembapan udara (%) |
| `temperature` | `float64` | angka | Suhu udara (°C) |
| `pressure` | `float64` | ≥ 0 | Tekanan udara (hPa/mbar) |
| `sr` | `float64` | ≥ 0 | Solar radiation |
| `rain_intensity` | `float64` | ≥ 0 | Intensitas curah hujan |

**Response Sukses (`200 OK`):**
```json
{
  "status": 1,
  "message": "Data berhasil diterima oleh Server Mock KLHK",
  "waktu": "2026-12-29 10:00:00"
}
```

**Daftar Response Error yang Mungkin Muncul:**

| HTTP Status | `status` | Contoh `message` | Penyebab |
|---|---|---|---|
| `400` | `0` | `"Payload tidak sesuai format"` / `"Validasi payload gagal (mode strict)"` | JSON rusak atau gagal validasi strict |
| `401` | `0` | `"Token tidak valid atau kosong"` | Header `Authorization` kosong / salah |
| `401` | `0` | `"Token Kadaluwarsa, silakan autentikasi ulang"` | Token expired / trigger `Expire Next Req` |
| `401` | `0` | `"Token telah dicabut (revoked)"` | Token di-revoke dari menu Tokens |
| `409` | `0` | `"Data duplikat ditolak (id_stasiun & waktu sudah ada)"` | Mode duplikat = `reject` |
| `429` | `0` | `"[SIMULASI] Terlalu banyak permintaan (Rate Limit)"` | Simulasi rate limit aktif |
| `500` | `0` | `"[SIMULASI] Internal server error pada server KLHK"` | Simulasi server error aktif |
| `200` | `0` | `"[SIMULASI] Ditolak oleh server (HTTP 200 dengan status 0)"` | Simulasi soft fail aktif |

---

## 5. Aturan Penting Sisi Client (HAWA AQMS)

Saat mengintegrasikan client AQMS ke mock server ini, pastikan aturan berikut dipatuhi:

1. **Cek field JSON `status == 1`**, bukan hanya kode HTTP `200`. (Gunakan simulasi `soft_fail` untuk memverifikasi!)
2. **Simpan/cache token** selama 6 jam dan gunakan ulang selama sisa masa berlaku > 5 menit.
3. **Auto re-auth & retry 1x**: jika `/api/v1/aqmdata` mengembalikan `status != 1` dan `message` mengandung `"Token Kadaluwarsa"`, `"kadaluwarsa"`, atau `"expired"`, kosongkan cache token → panggil `/api/v1/auth` → kirim ulang data 1 kali.
4. **Timeout HTTP client**: set minimal `30 detik` untuk `/api/v1/aqmdata`.
5. **Alias parameter PM2.5**: jika software internal menggunakan nama `PM2.5` atau `PM25`, keduanya harus dipetakan ke key JSON `pm25`.
6. **Format `waktu`**: wajib `yyyy-MM-dd HH:mm:ss` (misal `"2026-12-29 10:00:00"`, zona waktu `Asia/Jakarta`).

---

## 6. Contoh Integrasi (cURL, PowerShell, Go, Python)

### cURL (Bash / Git Bash)
```bash
# 1. Auth
curl -X POST http://localhost:8081/api/v1/auth \
  -H "Content-Type: application/json" \
  -d '{"username":"user_stasiun","password":"password_stasiun"}'

# 2. Kirim Data AQMS
curl -X POST http://localhost:8081/api/v1/aqmdata \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer MOCK-TOKEN-XYZ-12345" \
  -d '{
    "id_stasiun": "STASIUN_01",
    "waktu": "2026-12-29 10:00:00",
    "pm10": 45.2, "pm25": 22.1, "so2": 10.5, "co": 1.2,
    "o3": 30.0, "no2": 15.4, "hc": 0.0,
    "ws": 2.5, "wd": 180.0,
    "stat_pm10": 1, "stat_pm25": 1, "stat_so2": 1,
    "stat_co": 1, "stat_o3": 1, "stat_no2": 1, "stat_hc": 0,
    "humidity": 65.0, "temperature": 29.5, "pressure": 1012.3,
    "sr": 500.0, "rain_intensity": 0.0
  }'
```

### PowerShell (Windows)
```powershell
# 1. Auth
$auth = Invoke-RestMethod -Uri "http://localhost:8081/api/v1/auth" `
  -Method Post -ContentType "application/json" `
  -Body '{"username":"user_stasiun","password":"password_stasiun"}'

# 2. Kirim Data
$headers = @{ Authorization = "Bearer $($auth.token)" }
$body = @{
  id_stasiun = "STASIUN_01"
  waktu = (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
  pm10 = 45.2; pm25 = 22.1; so2 = 10.5; co = 1.2; o3 = 30.0; no2 = 15.4; hc = 0.0
  ws = 2.5; wd = 180.0
  stat_pm10 = 1; stat_pm25 = 1; stat_so2 = 1; stat_co = 1; stat_o3 = 1; stat_no2 = 1; stat_hc = 0
  humidity = 65.0; temperature = 29.5; pressure = 1012.3; sr = 500.0; rain_intensity = 0.0
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:8081/api/v1/aqmdata" `
  -Method Post -ContentType "application/json" -Headers $headers -Body $body
```

### Python (`requests`)
```python
import requests
from datetime import datetime

BASE = "http://localhost:8081/api/v1"

# 1. Auth
auth = requests.post(f"{BASE}/auth", json={
    "username": "user_stasiun",
    "password": "password_stasiun",
}, timeout=15).json()
token = auth["token"]

# 2. Kirim data
payload = {
    "id_stasiun": "STASIUN_01",
    "waktu": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    "pm10": 45.2, "pm25": 22.1, "so2": 10.5, "co": 1.2,
    "o3": 30.0, "no2": 15.4, "hc": 0.0,
    "ws": 2.5, "wd": 180.0,
    "stat_pm10": 1, "stat_pm25": 1, "stat_so2": 1,
    "stat_co": 1, "stat_o3": 1, "stat_no2": 1, "stat_hc": 0,
    "humidity": 65.0, "temperature": 29.5, "pressure": 1012.3,
    "sr": 500.0, "rain_intensity": 0.0,
}
res = requests.post(
    f"{BASE}/aqmdata",
    headers={"Authorization": f"Bearer {token}"},
    json=payload,
    timeout=30,
)
print(res.status_code, res.json())
```

---

## 7. Panduan Penggunaan Dashboard (Frontend)

Indikator **`Live Stream Aktif`** di kiri bawah sidebar menandakan dashboard terhubung real-time ke backend via SSE.

### 7.1 Dashboard (Overview)
- **KPI Cards**: ringkasan Total Request, Data Diterima, Success Rate, Stasiun Aktif, dan Avg Latency.
- **Endpoint Integrasi**: tombol copy cepat untuk `auth_url` dan `data_url`.
- **Aksi Cepat**:
  - **Kirim Sample Data**: otomatis memanggil `/auth` lalu mengirim payload dummy acak ke `/aqmdata`.
  - **Expire Next Req**: mengaktifkan trigger one-shot sehingga request `/aqmdata` berikutnya mengembalikan `401 "Token Kadaluwarsa"`.
- **Traffic Chart**: perbandingan request sukses vs gagal selama 12 jam terakhir.
- **Aktivitas Terbaru**: klik salah satu baris untuk langsung membuka detail log-nya.

### 7.2 Request Logs
- Filter berdasarkan **endpoint** (`/auth`, `/aqmdata`), **status** (sukses, gagal, 401, 400, 409, 429, 500), **stasiun**, atau kata kunci pencarian.
- Klik baris untuk membuka **Detail Drawer** berisi:
  - Request Headers (termasuk `Authorization`)
  - Pretty Request Body JSON
  - Pretty Response Body JSON
  - Catatan validasi (jika ada warning/error)
  - Tag `SIM` jika response berasal dari Chaos Simulator.
- Tombol **Hapus Log** untuk membersihkan seluruh riwayat log.

### 7.3 Data History
- Menampilkan seluruh pembacaan sensor yang berhasil diterima dalam bentuk tabel.
- Dilengkapi **Grafik Tren Polutan** (PM10, PM2.5, SO2, NO2, O3).
- Klik baris untuk melihat payload JSON mentahnya.
- Tombol **CSV** dan **JSON** untuk mengunduh/export data (mendukung filter stasiun & pencarian).

### 7.4 Stations
- Kartu ringkasan per `id_stasiun` menampilkan jumlah record, jumlah duplikat, nilai sensor terbaru, badge `stat=1`/`stat=0`, serta tombol pintas ke **History** atau **Logs** khusus stasiun tersebut.

### 7.5 Tokens & Auth
- Daftar token yang pernah diterbitkan beserta status (`active`, `expired`, `revoked`), username, mode, waktu kadaluwarsa, dan jumlah hit.
- Tombol **Expire**: memaksa token menjadi kadaluwarsa → request berikutnya akan mendapat pesan `"Token Kadaluwarsa"`.
- Tombol **Revoke**: mencabut token secara permanen → request berikutnya mendapat `401 "Token telah dicabut (revoked)"`.

### 7.6 Settings & Chaos Simulator
Semua perubahan berlaku **seketika tanpa restart server**:
- **Autentikasi & Token**: pilih `static` atau `dynamic`, ubah TTL (menit), aktifkan validasi kredensial strict.
- **Validasi Payload**: `lenient` (warning saja) vs `strict` (tolak HTTP `400`).
- **Penanganan Duplikat**: `allow`, `warn` (tanda `DUP`), atau `reject` (HTTP `409`).
- **Chaos Mode**: simulasi error `401`/`429`/`500`/`200 soft_fail`, response delay (`ms`), dan checkbox one-shot `force_next_data_expired`.
- **Test Request Simulator** (kolom kanan): kirim request HTTP sungguhan ke `/auth` atau `/aqmdata` langsung dari browser.

---

## 8. Skenario Testing yang Direkomendasikan

| # | Skenario | Cara Setting di Mock Server | Ekspektasi di Client (HAWA AQMS) |
|---|---|---|---|
| 1 | **Normal Flow** | Semua simulasi `normal`, token `static` | Auth berhasil, data tersimpan, status sukses |
| 2 | **Auto Re-auth & Retry** | Klik **Expire Next Req** di Dashboard | Kiriman pertama `401 Token Kadaluwarsa` → client re-auth → retry sukses `200` |
| 3 | **Soft Fail (HTTP 200, status 0)** | `Simulasi /aqmdata = soft_fail` | Client **harus** menganggap pengiriman gagal |
| 4 | **Validasi Ketat Payload** | `Validation Mode = strict` | Payload kurang field/format `waktu` salah ditolak `400` |
| 5 | **Deteksi Data Duplikat** | `Duplicate Mode = reject` | Pengiriman ulang `id_stasiun` + `waktu` sama ditolak `409` |
| 6 | **Rate Limit / Server Down** | `Simulasi /aqmdata = rate_limit` atau `server_error` | Client mencatat log gagal dan tidak crash |
| 7 | **Timeout 30 Detik** | Set `Delay Response = 32000` ms | Client memicu timeout dengan rapi tanpa hang |
| 8 | **Dynamic Token Expiry** | `Token Mode = dynamic`, `TTL = 1` menit | Setelah 1 menit, token expired dan memicu re-auth |

---

## 9. Troubleshooting Umum

- **Dashboard menunjukkan `"Menghubungkan..."` (titik merah):**
  Pastikan backend Go sedang berjalan dan tidak ada proxy/antivirus yang memblokir koneksi SSE ke `/admin/api/stream`.
- **Error port `8081` sudah dipakai (`address already in use`):**
  Hentikan proses lama yang memakai `8081`, atau jalankan di port lain dengan `$env:PORT="8082"; go run ./cmd/server`.
- **HAWA AQMS gagal connect dari komputer lain:**
  Gunakan IP LAN komputer mock server (bukan `localhost`) dan buka port `8081` di Windows Firewall (Inbound Rule → TCP → 8081).
- **Reset seluruh data testing:**
  Hapus lewat tombol **Hapus Log** / **Hapus** di UI, atau hapus file `backend/data/mock_klhk.json` lalu restart backend.
