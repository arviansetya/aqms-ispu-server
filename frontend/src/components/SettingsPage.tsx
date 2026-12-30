import { useEffect, useState } from 'react';
import { Save, Send, Zap, CheckCircle2 } from 'lucide-react';
import { api, formatWaktuNow } from '../api';
import { Settings } from '../types';

interface Props {
  settings: Settings | null;
  onSettingsUpdated: (s: Settings) => void;
}

export function SettingsPage({ settings, onSettingsUpdated }: Props) {
  const [form, setForm] = useState<Settings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [simTarget, setSimTarget] = useState<'auth' | 'aqmdata'>('aqmdata');
  const [simToken, setSimToken] = useState('MOCK-TOKEN-XYZ-12345');
  const [simStasiun, setSimStasiun] = useState('STASIUN_01');
  const [simResult, setSimResult] = useState('');
  const [simBusy, setSimBusy] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  if (!form) {
    return <div className="text-xs text-slate-400">Memuat konfigurasi...</div>;
  }

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings(form);
      onSettingsUpdated(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const runSim = async () => {
    setSimBusy(true);
    setSimResult('');
    try {
      const payload =
        simTarget === 'auth'
          ? { username: 'user_stasiun', password: 'password_stasiun' }
          : {
              id_stasiun: simStasiun,
              waktu: formatWaktuNow(),
              pm10: Number((35 + Math.random() * 25).toFixed(2)),
              pm25: Number((15 + Math.random() * 18).toFixed(2)),
              so2: Number((8 + Math.random() * 8).toFixed(2)),
              co: Number((0.8 + Math.random() * 1.2).toFixed(2)),
              o3: Number((22 + Math.random() * 15).toFixed(2)),
              no2: Number((10 + Math.random() * 12).toFixed(2)),
              hc: 0.0,
              ws: Number((1.5 + Math.random() * 3).toFixed(2)),
              wd: Math.round(Math.random() * 360),
              stat_pm10: 1,
              stat_pm25: 1,
              stat_so2: 1,
              stat_co: 1,
              stat_o3: 1,
              stat_no2: 1,
              stat_hc: 0,
              humidity: Number((55 + Math.random() * 25).toFixed(2)),
              temperature: Number((26 + Math.random() * 6).toFixed(2)),
              pressure: Number((1008 + Math.random() * 8).toFixed(2)),
              sr: Number((300 + Math.random() * 400).toFixed(2)),
              rain_intensity: 0.0,
            };
      const res = await api.simulateSend(simTarget, payload, simToken);
      setSimResult(JSON.stringify(res, null, 2));
      if (
        simTarget === 'auth' &&
        typeof res.response === 'object' &&
        res.response !== null &&
        'token' in res.response
      ) {
        const tok = (res.response as { token?: string }).token;
        if (tok) setSimToken(tok);
      }
    } catch (e) {
      setSimResult(String(e));
    } finally {
      setSimBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <div className="xl:col-span-2 space-y-5">
        <section className="space-y-4 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <h2 className="text-sm font-semibold text-white">Autentikasi & Token</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">Mode Token</span>
              <select
                value={form.token_mode}
                onChange={(e) =>
                  setForm({ ...form, token_mode: e.target.value as 'static' | 'dynamic' })
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              >
                <option value="static">Static Token</option>
                <option value="dynamic">Dynamic Token (per /auth)</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">TTL Token (menit)</span>
              <input
                type="number"
                min={1}
                value={form.token_ttl_minutes}
                onChange={(e) =>
                  setForm({ ...form, token_ttl_minutes: Number(e.target.value) || 1 })
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">Static Token Value</span>
              <input
                value={form.static_token}
                onChange={(e) => setForm({ ...form, static_token: e.target.value })}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-sky-300"
              />
            </label>
            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.auth_strict_credentials}
                  onChange={(e) =>
                    setForm({ ...form, auth_strict_credentials: e.target.checked })
                  }
                  className="accent-sky-500"
                />
                <span>Validasi username & password strict</span>
              </label>
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <h2 className="text-sm font-semibold text-white">Validasi & Duplikasi</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">Validasi Payload</span>
              <select
                value={form.validation_mode}
                onChange={(e) =>
                  setForm({ ...form, validation_mode: e.target.value as 'lenient' | 'strict' })
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              >
                <option value="lenient">Lenient (warning saja)</option>
                <option value="strict">Strict (tolak HTTP 400)</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">Penanganan Duplikat</span>
              <select
                value={form.duplicate_mode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    duplicate_mode: e.target.value as 'allow' | 'warn' | 'reject',
                  })
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              >
                <option value="allow">Allow (simpan biasa)</option>
                <option value="warn">Warn (tandai DUP)</option>
                <option value="reject">Reject (tolak HTTP 409)</option>
              </select>
            </label>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-amber-500/25 bg-slate-900/50 p-5">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">Simulasi Error & Latency</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">/api/v1/auth</span>
              <select
                value={form.auth_simulation_mode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    auth_simulation_mode: e.target.value as Settings['auth_simulation_mode'],
                  })
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              >
                <option value="normal">Normal</option>
                <option value="invalid_credentials">401 Invalid</option>
                <option value="server_error">500 Error</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">/api/v1/aqmdata</span>
              <select
                value={form.data_simulation_mode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    data_simulation_mode: e.target.value as Settings['data_simulation_mode'],
                  })
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              >
                <option value="normal">Normal</option>
                <option value="expired_token">401 Token Kadaluwarsa</option>
                <option value="invalid_token">401 Invalid Token</option>
                <option value="rate_limit">429 Rate Limit</option>
                <option value="server_error">500 Server Error</option>
                <option value="soft_fail">200 Soft Fail (status=0)</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-400">Delay (ms)</span>
              <input
                type="number"
                min={0}
                max={35000}
                step={500}
                value={form.delay_ms}
                onChange={(e) => setForm({ ...form, delay_ms: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
              />
            </label>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-xs text-amber-200">
            <input
              type="checkbox"
              checked={form.force_next_data_expired}
              onChange={(e) =>
                setForm({ ...form, force_next_data_expired: e.target.checked })
              }
              className="accent-amber-500"
            />
            <span>
              <strong>One-shot:</strong> paksa request berikutnya mengembalikan{' '}
              <code>"Token Kadaluwarsa"</code>.
            </span>
          </label>
        </section>

        <div className="flex items-center justify-end gap-3">
          {savedToast && (
            <span className="flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Tersimpan
            </span>
          )}
          <button
            onClick={save}
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
          </button>
        </div>
      </div>

      {/* Built-in Test Sender */}
      <div className="h-fit space-y-4 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
        <div>
          <h2 className="text-sm font-semibold text-white">Test Request Simulator</h2>
          <p className="mt-1 text-xs text-slate-400">
            Kirim request HTTP sungguhan langsung dari browser.
          </p>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="text-slate-400">Endpoint</span>
          <select
            value={simTarget}
            onChange={(e) => setSimTarget(e.target.value as 'auth' | 'aqmdata')}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-slate-100"
          >
            <option value="auth">POST /api/v1/auth</option>
            <option value="aqmdata">POST /api/v1/aqmdata</option>
          </select>
        </label>

        {simTarget === 'aqmdata' && (
          <>
            <label className="block space-y-1.5 text-xs">
              <span className="text-slate-400">Bearer Token</span>
              <input
                value={simToken}
                onChange={(e) => setSimToken(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-sky-300"
              />
            </label>
            <label className="block space-y-1.5 text-xs">
              <span className="text-slate-400">ID Stasiun</span>
              <input
                value={simStasiun}
                onChange={(e) => setSimStasiun(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100"
              />
            </label>
          </>
        )}

        <button
          onClick={runSim}
          disabled={simBusy}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {simBusy ? 'Mengirim...' : 'Kirim Request'}
        </button>

        {simResult && (
          <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
            {simResult}
          </pre>
        )}
      </div>
    </div>
  );
}
