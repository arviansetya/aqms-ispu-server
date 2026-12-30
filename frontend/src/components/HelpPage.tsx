import { useState } from 'react';
import {
  Check,
  Copy,
  Terminal,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  BookOpen,
  Globe,
  CheckCircle2,
  FlaskConical,
} from 'lucide-react';

type SnippetLang = 'curl' | 'powershell' | 'python';

export function HelpPage() {
  const [copied, setCopied] = useState<string | null>(null);
  const [lang, setLang] = useState<SnippetLang>('curl');

  const baseOrigin = window.location.origin.includes('5173') || window.location.origin.includes('5174')
    ? 'http://localhost:8081'
    : window.location.origin;

  const authUrl = `${baseOrigin}/api/v1/auth`;
  const dataUrl = `${baseOrigin}/api/v1/aqmdata`;

  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const snippets: Record<SnippetLang, { label: string; code: string }> = {
    curl: {
      label: 'cURL',
      code: `# 1. Autentikasi (mendapatkan token)
curl -X POST ${authUrl} \\
  -H "Content-Type: application/json" \\
  -d '{"username":"user_stasiun","password":"password_stasiun"}'

# 2. Kirim data sensor AQMS
curl -X POST ${dataUrl} \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer MOCK-TOKEN-XYZ-12345" \\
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
  }'`,
    },
    powershell: {
      label: 'PowerShell',
      code: `# 1. Autentikasi
$auth = Invoke-RestMethod -Uri "${authUrl}" \`
  -Method Post -ContentType "application/json" \`
  -Body '{"username":"user_stasiun","password":"password_stasiun"}'

# 2. Kirim data AQMS
$headers = @{ Authorization = "Bearer $($auth.token)" }
$body = @{
  id_stasiun = "STASIUN_01"
  waktu = (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
  pm10 = 45.2; pm25 = 22.1; so2 = 10.5; co = 1.2; o3 = 30.0; no2 = 15.4; hc = 0.0
  ws = 2.5; wd = 180.0
  stat_pm10 = 1; stat_pm25 = 1; stat_so2 = 1; stat_co = 1; stat_o3 = 1; stat_no2 = 1; stat_hc = 0
  humidity = 65.0; temperature = 29.5; pressure = 1012.3; sr = 500.0; rain_intensity = 0.0
} | ConvertTo-Json

Invoke-RestMethod -Uri "${dataUrl}" \`
  -Method Post -ContentType "application/json" -Headers $headers -Body $body`,
    },
    python: {
      label: 'Python',
      code: `import requests
from datetime import datetime

# 1. Autentikasi
auth = requests.post("${authUrl}", json={
    "username": "user_stasiun",
    "password": "password_stasiun",
}, timeout=15).json()

# 2. Kirim data AQMS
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
    "${dataUrl}",
    headers={"Authorization": f"Bearer {auth['token']}"},
    json=payload,
    timeout=30,
)
print(res.status_code, res.json())`,
    },
  };

  const fields = [
    { name: 'id_stasiun', type: 'string', rule: 'Wajib (strict)', desc: 'ID unik stasiun pengirim' },
    { name: 'waktu', type: 'string', rule: 'yyyy-MM-dd HH:mm:ss', desc: 'Timestamp pembacaan sensor' },
    { name: 'pm10, pm25, so2, co, o3, no2, hc', type: 'float64', rule: '≥ 0', desc: 'Nilai rata-rata parameter polutan' },
    { name: 'stat_pm10 .. stat_hc', type: 'int', rule: '0 atau 1', desc: '1 = sensor aktif, 0 = tidak tersedia' },
    { name: 'ws, wd', type: 'float64', rule: 'ws ≥ 0, wd 0–360', desc: 'Kecepatan & arah angin' },
    { name: 'humidity, temperature', type: 'float64', rule: 'RH 0–100%', desc: 'Kelembapan & suhu udara (°C)' },
    { name: 'pressure, sr, rain_intensity', type: 'float64', rule: '≥ 0', desc: 'Tekanan, radiasi surya, curah hujan' },
  ];

  const scenarios = [
    { title: 'Normal Flow', setup: 'Semua simulasi normal', expect: 'Auth 200 → Data tersimpan 200 (status=1)' },
    { title: 'Auto Re-auth & Retry', setup: 'Klik "Expire Next Req" di Overview', expect: '401 Token Kadaluwarsa → re-auth → retry 200' },
    { title: 'Soft Fail (HTTP 200)', setup: 'Simulasi /aqmdata = soft_fail', expect: 'Client wajib anggap gagal karena status=0' },
    { title: 'Duplikasi Data', setup: 'Duplicate Mode = Reject', expect: 'Payload ganda (stasiun + waktu) ditolak 409' },
    { title: 'Validasi Ketat', setup: 'Validation Mode = Strict', expect: 'Format waktu / field salah ditolak 400' },
    { title: 'Timeout 30s', setup: 'Delay Response = 32000 ms', expect: 'Client memicu timeout tanpa hang' },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Integration Endpoints */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sky-400 text-xs font-semibold uppercase tracking-wider">
              <BookOpen className="h-3.5 w-3.5" /> Quick Start Integrasi
            </div>
            <h2 className="mt-1.5 text-base font-semibold text-white">
              Menghubungkan HAWA AQMS ke Mock Server
            </h2>
            <p className="mt-1 text-xs text-slate-400 max-w-2xl">
              Salin endpoint di bawah ke menu <strong className="text-slate-200">Configuration → ISPU Integration</strong> di HAWA AQMS.
              Jika HAWA AQMS berjalan online, gunakan URL publik dari Cloudflare Tunnel.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            { key: 'auth', label: 'URL Autentikasi (POST)', url: authUrl, badge: 'auth_url' },
            { key: 'data', label: 'URL Pengiriman Data (POST)', url: dataUrl, badge: 'data_url' },
          ].map((item) => (
            <div
              key={item.key}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-400">{item.label}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {item.badge}
                  </span>
                </div>
                <div className="mt-1 truncate font-mono text-xs text-sky-300">{item.url}</div>
              </div>
              <button
                onClick={() => copy(item.key, item.url)}
                className="shrink-0 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700"
              >
                {copied === item.key ? (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <Check className="h-3.5 w-3.5" /> Disalin
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </span>
                )}
              </button>
            </div>
          ))}
        </div>

        {/* Integration flow steps */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            { step: '01', title: 'Isi Kredensial & URL', desc: 'Masukkan ID Stasiun, username/password (bebas di mode non-strict), lalu paste kedua URL di atas.' },
            { step: '02', title: 'Simpan & Test Koneksi', desc: 'Klik Simpan Konfigurasi lalu Test Koneksi. Request POST /auth harus muncul 200 OK di Request Logs.' },
            { step: '03', title: 'Aktifkan Auto Send', desc: 'Atur interval (disarankan pendek saat uji coba) & pantau data masuk real-time di Overview & History.' },
          ].map((s) => (
            <div key={s.step} className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-4">
              <div className="font-mono text-[11px] font-semibold text-sky-400">LANGKAH {s.step}</div>
              <div className="mt-1 text-xs font-semibold text-white">{s.title}</div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Online / Cloudflare Tunnel note + Client rules */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Globe className="h-4 w-4 text-sky-400" />
            HAWA AQMS Online (Cloudflare Tunnel)
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Server online tidak dapat mengakses <code className="text-slate-200">http://localhost:8081</code> di komputermu.
            Jalankan perintah ini di terminal terpisah untuk mendapatkan URL HTTPS publik:
          </p>
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5">
            <code className="truncate font-mono text-xs text-emerald-300">
              cloudflared tunnel --url http://localhost:8081
            </code>
            <button
              onClick={() => copy('cf', 'cloudflared tunnel --url http://localhost:8081')}
              className="shrink-0 text-slate-400 hover:text-white"
              title="Copy command"
            >
              {copied === 'cf' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <p className="mt-2.5 text-[11px] text-slate-500">
            Ganti bagian host URL di HAWA AQMS dengan domain <code className="text-slate-400">https://xxx.trycloudflare.com</code> yang muncul.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Aturan Penting Client (HAWA AQMS)
          </div>
          <ul className="mt-3 space-y-2 text-xs text-slate-300">
            {[
              <>Sukses ditentukan oleh JSON <code className="text-emerald-300">status == 1</code>, bukan hanya HTTP 200.</>,
              <>Token di-cache selama <strong>6 jam</strong> dan dipakai ulang jika sisa masa berlaku &gt; 5 menit.</>,
              <>Pesan berisi <code className="text-amber-300">kadaluwarsa / expired</code> memicu auto re-auth &amp; retry 1x.</>,
              <>Timeout HTTP client untuk <code className="text-sky-300">/aqmdata</code> adalah <strong>30 detik</strong>.</>,
            ].map((item, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                <span className="leading-relaxed text-slate-300">{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Code Examples */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Terminal className="h-4 w-4 text-sky-400" />
            Contoh Integrasi Cepat
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
            {(['curl', 'powershell', 'python'] as SnippetLang[]).map((k) => (
              <button
                key={k}
                onClick={() => setLang(k)}
                className={`rounded-md px-3 py-1 text-[11px] font-medium transition ${
                  lang === k
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {snippets[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="relative mt-3">
          <button
            onClick={() => copy('snippet', snippets[lang].code)}
            className="absolute right-3 top-3 flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
          >
            {copied === 'snippet' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied === 'snippet' ? 'Disalin' : 'Copy'}
          </button>
          <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-4 pr-24 font-mono text-[11px] leading-relaxed text-emerald-300/95">
            {snippets[lang].code}
          </pre>
        </div>
      </section>

      {/* Payload Schema & Test Scenarios */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <section className="xl:col-span-3 overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/50">
          <div className="border-b border-slate-800/80 px-5 py-3.5 text-sm font-semibold text-white">
            Kontrak Payload <code className="ml-1 text-xs font-mono text-sky-300">/api/v1/aqmdata</code>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Field</th>
                  <th className="px-4 py-2.5">Tipe</th>
                  <th className="px-4 py-2.5">Aturan</th>
                  <th className="px-4 py-2.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {fields.map((f) => (
                  <tr key={f.name}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-sky-300">{f.name}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">{f.type}</td>
                    <td className="px-4 py-2.5 text-[11px] text-amber-300/90">{f.rule}</td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-300">{f.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-2 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FlaskConical className="h-4 w-4 text-amber-400" />
            Skenario Pengujian
          </div>
          <div className="mt-3 space-y-2.5">
            {scenarios.map((sc) => (
              <div
                key={sc.title}
                className="rounded-xl border border-slate-800/70 bg-slate-950/40 px-3.5 py-2.5 text-xs"
              >
                <div className="font-semibold text-white">{sc.title}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>{sc.setup}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-slate-600" />
                  <span className="text-emerald-300/90">{sc.expect}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Troubleshooting */}
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <AlertCircle className="h-4 w-4 text-rose-400" />
          Troubleshooting Cepat
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-3.5">
            <div className="font-semibold text-slate-100">502 Bad Gateway</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Pastikan HAWA AQMS tidak memakai <code>localhost:8081</code> jika servernya online, dan pastikan backend <code>mock-ispu</code> sedang aktif.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-3.5">
            <div className="font-semibold text-slate-100">Data Masuk Dobel (DUP)</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Cek scheduler di sisi HAWA AQMS (duplikat goroutine/worker atau 2 unit dengan <code>id_stasiun</code> sama). Aktifkan mode <strong>Reject (409)</strong> di Settings untuk uji penolakan.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-3.5">
            <div className="font-semibold text-slate-100">Export Excel (.xlsx) Jadi JSON</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Pastikan proses backend sudah di-restart ke build terbaru supaya endpoint <code>?format=xlsx</code> aktif.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
