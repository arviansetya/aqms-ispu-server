import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Radio,
  Send,
  Zap,
  Check,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { OverviewStats, RequestLog } from '../types';
import { formatTime } from '../api';

interface Props {
  overview: OverviewStats | null;
  onForceExpired: () => Promise<void>;
  onSendSample: () => Promise<void>;
  onSelectLog: (log: RequestLog) => void;
  onNavigate: (tab: string) => void;
}

export function OverviewPage({
  overview,
  onForceExpired,
  onSendSample,
  onSelectLog,
  onNavigate,
}: Props) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const copy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const baseOrigin =
    window.location.origin.includes('5173') || window.location.origin.includes('5174')
      ? 'http://localhost:8081'
      : window.location.origin;

  const authUrl = `${baseOrigin}/api/v1/auth`;
  const dataUrl = `${baseOrigin}/api/v1/aqmdata`;

  const runAction = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const kpis = [
    {
      label: 'Total Requests',
      value: overview?.total_requests ?? 0,
      sub: `${overview?.auth_requests ?? 0} auth · ${overview?.data_requests ?? 0} data`,
      icon: Activity,
      accent: 'text-sky-400',
    },
    {
      label: 'Data Diterima',
      value: overview?.total_records ?? 0,
      sub:
        (overview?.duplicate_count ?? 0) > 0
          ? `${overview?.duplicate_count} duplikat terdeteksi`
          : 'Semua unik',
      icon: Database,
      accent: 'text-emerald-400',
    },
    {
      label: 'Success Rate',
      value: `${(overview?.success_rate ?? 0).toFixed(1)}%`,
      sub: `${overview?.error_count ?? 0} request gagal`,
      icon: CheckCircle2,
      accent: 'text-teal-400',
    },
    {
      label: 'Stasiun Aktif',
      value: overview?.active_stations ?? 0,
      sub: `${overview?.active_tokens ?? 0} token aktif`,
      icon: Radio,
      accent: 'text-violet-400',
    },
    {
      label: 'Avg Latency',
      value: `${(overview?.avg_latency_ms ?? 0).toFixed(0)} ms`,
      sub:
        (overview?.settings.delay_ms ?? 0) > 0
          ? `delay +${overview?.settings.delay_ms}ms`
          : 'Tanpa delay',
      icon: Clock,
      accent: 'text-amber-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4.5 transition hover:border-slate-700/80"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">{k.label}</span>
                <Icon className={`h-4 w-4 ${k.accent}`} />
              </div>
              <div className="mt-2.5 text-2xl font-semibold tracking-tight text-white tabular-nums">
                {k.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{k.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Endpoints & Quick Actions bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          {[
            { key: 'auth', label: 'AUTH', val: authUrl },
            { key: 'data', label: 'DATA', val: dataUrl },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => copy(item.key, item.val)}
              className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-left transition hover:border-slate-700"
              title="Klik untuk copy URL"
            >
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                {item.label}
              </span>
              <span className="max-w-[260px] truncate font-mono text-xs text-sky-300">
                {item.val}
              </span>
              {copiedKey === item.key ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0 text-slate-500 group-hover:text-slate-300" />
              )}
            </button>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={() => runAction('sample', onSendSample)}
            disabled={busy !== null}
            className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {busy === 'sample' ? 'Mengirim...' : 'Kirim Sample'}
          </button>
          <button
            onClick={() => runAction('expire', onForceExpired)}
            disabled={busy !== null}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition disabled:opacity-50 ${
              overview?.settings.force_next_data_expired
                ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            {overview?.settings.force_next_data_expired ? 'Expired Armed' : 'Expire Next Req'}
          </button>
        </div>
      </div>

      {/* Traffic Chart & Recent Activity */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Traffic Request (12 Jam)</h2>
              <p className="text-[11px] text-slate-500">Perbandingan sukses vs gagal per jam</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Sukses
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400" /> Gagal
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview?.traffic_buckets ?? []} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.06)' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="success" name="Sukses" fill="#10b981" radius={[5, 5, 0, 0]} />
                <Bar dataKey="errors" name="Gagal" fill="#f43f5e" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="flex flex-col rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Aktivitas Terbaru</h2>
            <button
              onClick={() => onNavigate('logs')}
              className="flex items-center gap-0.5 text-[11px] font-medium text-sky-400 hover:text-sky-300"
            >
              Semua <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto max-h-64 pr-1">
            {!overview?.recent_logs?.length ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Belum ada request masuk.
              </div>
            ) : (
              overview.recent_logs.map((l) => (
                <button
                  key={l.id}
                  onClick={() => onSelectLog(l)}
                  className="w-full rounded-xl border border-slate-800/60 bg-slate-950/50 px-3 py-2 text-left transition hover:border-slate-700 hover:bg-slate-900/80"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          l.api_status === 1 ? 'bg-emerald-400' : 'bg-rose-400'
                        }`}
                      />
                      <span className="truncate font-mono text-xs text-slate-200">
                        {l.endpoint.replace('/api/v1', '')}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {l.http_status}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                      {l.latency_ms}ms
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="truncate">
                      {l.id_stasiun ? (
                        <span className="text-sky-300/90">{l.id_stasiun}</span>
                      ) : l.username ? (
                        <span className="inline-flex items-center gap-1">
                          <KeyRound className="h-3 w-3" /> {l.username}
                        </span>
                      ) : (
                        l.message
                      )}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-500 tabular-nums">
                      {formatTime(l.timestamp).split(',')[1] || formatTime(l.timestamp)}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
