# AQMS ISPU Server

Server integrasi & monitoring **AQMS / ISPU** berbasis **Go (Echo v4)** dan dashboard real-time **React + Vite + Tailwind + Recharts**. Dapat dijalankan sebagai aplikasi terpisah, container Docker, maupun **1 file `.exe` standalone** (backend + frontend ter-embed).

## Fitur Utama

### Backend (Go `echo/v4` — Default `:8081`)
- **API Integrasi AQMS**:
  - `POST /api/v1/auth` — autentikasi (`static` atau `dynamic` token dengan TTL configurable).
  - `POST /api/v1/aqmdata` — validasi Bearer token, parsing & validasi 23 field payload sensor, serta **atomic duplicate detection** `(id_stasiun, waktu)`.
- **Dashboard & Admin API (`/admin/api/*`)**:
  - Dilindungi login admin (default: `admin` / `admin123`, dapat diubah lewat env `ADMIN_USERNAME` & `ADMIN_PASSWORD`).
  - HTTP Hardening: `BodyLimit` 1MB, per-IP rate limiter (`RATE_LIMIT_RPS`), CORS whitelist (`CORS_ORIGINS`), security headers.
  - Real-time live stream via **Server-Sent Events (`GET /admin/api/stream`)**.
  - Export riwayat data ke **Excel (`.xlsx`)** berformat tabel rapi (header styled, border, auto-filter, freeze pane, highlight duplikat), **CSV**, dan **JSON**.
- **Persistent JSON Store**: otomatis menyimpan log, data sensor, token, dan settings ke `data/mock_klhk.json` (tanpa setup database eksternal).
- **Simulator & Chaos Testing**: one-shot `Token Kadaluwarsa`, simulasi `401`, `429`, `500`, `200` soft fail (`status: 0`), dan delay response.

### Frontend Dashboard (React + TypeScript)
- **Overview**: KPI real-time, grafik traffic 12 jam, copy endpoint cepat, aksi `Kirim Sample` & `Expire Next Req`, aktivitas terbaru.
- **Request Logs**: filter endpoint/status/stasiun/pencarian, drawer detail (headers, pretty JSON request/response, validasi, latency).
- **Data History**: filter stasiun, rentang waktu (`1 Jam`, `6 Jam`, `24 Jam`, `7 Hari`, `Semua`, `Custom`), toggle sembunyikan duplikat, grafik time-series Area/Line interaktif dengan zoom (`Brush`), dan export **Excel (`.xlsx`)** / JSON.
- **Stations**: ringkasan per `id_stasiun` dengan pembacaan sensor terbaru & indikator `ON`/`OFF`.
- **Tokens**: pantau masa berlaku token dengan aksi **Expire** dan **Revoke**.
- **Settings & Simulator**: konfigurasi runtime tanpa restart + test sender bawaan.
- **Help & Guide**: panduan integrasi langsung di dalam dashboard (contoh cURL, PowerShell, Python, skema payload, troubleshooting).

## Cara Menjalankan

### 1. Standalone Binary (Windows — BE + FE ter-embed)
```powershell
.\aqms-ispu-server.exe
```
Buka **`http://localhost:8081`** dan login dengan **`admin`** / **`admin123`**.

*(Opsional: ubah port, login, atau CORS via environment variable)*
```powershell
$env:PORT="8081"
$env:ADMIN_USERNAME="admin"
$env:ADMIN_PASSWORD="password-kuat"
$env:CORS_ORIGINS="https://ispu.domain-anda.com"
.\aqms-ispu-server.exe
```

### 2. Docker Compose
```powershell
Copy-Item .env.example .env
# Edit .env sesuai kebutuhan
docker compose up -d --build
```

### 3. Development Mode
Terminal 1 (Backend):
```powershell
cd backend
go run ./cmd/server
```
Terminal 2 (Frontend):
```powershell
cd frontend
npm install
npm run dev
```

## Konfigurasi Client (HAWA AQMS)

| Field | Nilai (Lokal) |
|---|---|
| `auth_url` | `http://localhost:8081/api/v1/auth` |
| `data_url` | `http://localhost:8081/api/v1/aqmdata` |
| `timezone` | `Asia/Jakarta` |

Panduan integrasi lengkap tersedia di [GUIDE_BOOK.md](GUIDE_BOOK.md).

## Build Standalone `.exe` (BE + FE Embed)
```powershell
# 1. Build frontend
cd frontend
npm run build

# 2. Copy hasil build ke package embed Go
Remove-Item -Recurse -Force ..\backend\internal\webui\dist -ErrorAction SilentlyContinue
Copy-Item -Recurse dist ..\backend\internal\webui\dist

# 3. Compile single binary
cd ..\backend
go build -trimpath -ldflags="-s -w" -o ..\aqms-ispu-server.exe ./cmd/server
```
