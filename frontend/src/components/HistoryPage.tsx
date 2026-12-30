import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  FileSpreadsheet,
  Download,
  RefreshCw,
  Search,
  Trash2,
  ChevronLeft,
  ChevronRight,
  X,
  Calendar,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Brush,
} from 'recharts';
import { api, formatTime, withToken } from '../api';
import { AQMSRecord, StationSummary } from '../types';

interface Props {
  refreshSignal: number;
  initialStation?: string;
}

type RangePreset = 'all' | '1h' | '6h' | '24h' | '7d' | 'custom';
type ChartType = 'area' | 'line';

const SERIES_META: { key: string; label: string; color: string; unit: string; defaultOn: boolean }[] = [
  { key: 'pm10', label: 'PM10', color: '#38bdf8', unit: 'µg/m³', defaultOn: true },
  { key: 'pm25', label: 'PM2.5', color: '#10b981', unit: 'µg/m³', defaultOn: true },
  { key: 'so2', label: 'SO2', color: '#f59e0b', unit: 'µg/m³', defaultOn: false },
  { key: 'no2', label: 'NO2', color: '#a78bfa', unit: 'µg/m³', defaultOn: false },
  { key: 'o3', label: 'O3', color: '#fb7185', unit: 'µg/m³', defaultOn: false },
  { key: 'co', label: 'CO', color: '#2dd4bf', unit: 'µg/m³', defaultOn: false },
  { key: 'temperature', label: 'Suhu', color: '#fb923c', unit: '°C', defaultOn: false },
  { key: 'humidity', label: 'RH', color: '#60a5fa', unit: '%', defaultOn: false },
];

const fmt = (v: number) => {
  if (typeof v !== 'number' || Number.isNaN(v)) return '-';
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
};

function toWaktuParam(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function fromInputValue(val: string) {
  if (!val) return '';
  return val.replace('T', ' ') + (val.length === 16 ? ':00' : '');
}

export function HistoryPage({ refreshSignal, initialStation = '' }: Props) {
  const [items, setItems] = useState<AQMSRecord[]>([]);
  const [chartRecords, setChartRecords] = useState<AQMSRecord[]>([]);
  const [stations, setStations] = useState<StationSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  // Filters
  const [stasiun, setStasiun] = useState(initialStation);
  const [q, setQ] = useState('');
  const [range, setRange] = useState<RangePreset>('24h');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [hideDup, setHideDup] = useState(false);

  // Chart options
  const [chartType, setChartType] = useState<ChartType>('area');
  const [activeMetrics, setActiveMetrics] = useState<string[]>(
    SERIES_META.filter((m) => m.defaultOn).map((m) => m.key),
  );

  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<AQMSRecord | null>(null);
  const limit = 20;

  useEffect(() => {
    setStasiun(initialStation);
    setPage(1);
  }, [initialStation]);

  const { fromParam, toParam } = useMemo(() => {
    if (range === 'all') return { fromParam: '', toParam: '' };
    if (range === 'custom') {
      return {
        fromParam: fromInputValue(customFrom),
        toParam: fromInputValue(customTo),
      };
    }
    const now = new Date();
    const hoursMap: Record<Exclude<RangePreset, 'all' | 'custom'>, number> = {
      '1h': 1,
      '6h': 6,
      '24h': 24,
      '7d': 24 * 7,
    };
    const start = new Date(now.getTime() - hoursMap[range] * 3600 * 1000);
    return {
      fromParam: toWaktuParam(start),
      toParam: toWaktuParam(now),
    };
  }, [range, customFrom, customTo]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const common = {
        stasiun,
        q,
        from: fromParam,
        to: toParam,
      };
      const [tableRes, chartRes, stList] = await Promise.all([
        api.data({ ...common, page, limit }),
        api.data({ ...common, page: 1, limit: 250 }),
        api.stations(),
      ]);
      setItems(tableRes.items || []);
      setTotal(tableRes.total || 0);
      setChartRecords(chartRes.items || []);
      setStations(stList || []);
    } finally {
      setLoading(false);
    }
  }, [stasiun, q, fromParam, toParam, page]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const handleClear = async () => {
    if (!confirm('Hapus semua riwayat data AQMS?')) return;
    await api.clearData();
    load();
  };

  const toggleMetric = (key: string) => {
    setActiveMetrics((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev; // keep at least 1 visible
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const visibleTableItems = useMemo(
    () => (hideDup ? items.filter((r) => !r.is_duplicate) : items),
    [items, hideDup],
  );

  const chartData = useMemo(() => {
    const filtered = hideDup ? chartRecords.filter((r) => !r.is_duplicate) : chartRecords;
    const multiDay = range === '7d' || range === 'all' || range === 'custom';
    return [...filtered]
      .reverse()
      .map((r) => {
        const w = r.waktu || '';
        const label = w.length >= 16 ? (multiDay ? w.slice(5, 16) : w.slice(11, 16)) : formatTime(r.received_at);
        return {
          label,
          fullTime: w || formatTime(r.received_at),
          stasiun: r.id_stasiun,
          pm10: Number(r.payload.pm10.toFixed(2)),
          pm25: Number(r.payload.pm25.toFixed(2)),
          so2: Number(r.payload.so2.toFixed(2)),
          no2: Number(r.payload.no2.toFixed(2)),
          o3: Number(r.payload.o3.toFixed(2)),
          co: Number(r.payload.co.toFixed(2)),
          temperature: Number(r.payload.temperature.toFixed(2)),
          humidity: Number(r.payload.humidity.toFixed(2)),
        };
      });
  }, [chartRecords, hideDup, range]);

  const exportUrl = (format: 'xlsx' | 'json') => {
    const qs = new URLSearchParams({ format });
    if (stasiun) qs.set('stasiun', stasiun);
    if (q) qs.set('q', q);
    if (fromParam) qs.set('from', fromParam);
    if (toParam) qs.set('to', toParam);
    return withToken(`/admin/api/data/export?${qs.toString()}`);
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));
  const selectedSeries = SERIES_META.filter((m) => activeMetrics.includes(m.key));

  const presets: { id: RangePreset; label: string }[] = [
    { id: '1h', label: '1 Jam' },
    { id: '6h', label: '6 Jam' },
    { id: '24h', label: '24 Jam' },
    { id: '7d', label: '7 Hari' },
    { id: 'all', label: 'Semua' },
    { id: 'custom', label: 'Custom' },
  ];

  return (
    <div className="space-y-5">
      {/* Filter & Time Range Toolbar */}
      <div className="space-y-3 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari waktu atau payload..."
                className="w-52 rounded-xl border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Station dropdown */}
            <select
              value={stasiun}
              onChange={(e) => {
                setStasiun(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Semua Stasiun</option>
              {stations.map((s) => (
                <option key={s.id_stasiun} value={s.id_stasiun}>
                  {s.id_stasiun} ({s.total_records})
                </option>
              ))}
            </select>

            {/* Hide duplicates toggle */}
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={hideDup}
                onChange={(e) => setHideDup(e.target.checked)}
                className="accent-sky-500"
              />
              Sembunyikan DUP
            </label>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={exportUrl('xlsx')}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-500"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel (.xlsx)
            </a>
            <a
              href={exportUrl('json')}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </a>
            <button
              onClick={load}
              className="rounded-xl border border-slate-700/80 bg-slate-800/80 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              title="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={handleClear}
              className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
              title="Hapus semua data"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Time range selector */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/70 pt-3">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Calendar className="h-3.5 w-3.5" /> Rentang:
          </span>
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
            {presets.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setRange(p.id);
                  setPage(1);
                }}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                  range === p.id
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={customFrom}
                onChange={(e) => {
                  setCustomFrom(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
              />
              <span className="text-[11px] text-slate-500">s/d</span>
              <input
                type="datetime-local"
                value={customTo}
                onChange={(e) => {
                  setCustomTo(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Interactive Time-Series Chart */}
      {chartData.length > 0 && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Grafik Time-Series {stasiun ? `— ${stasiun}` : '(Semua Stasiun)'}
              </h3>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Menampilkan {chartData.length} titik data · geser slider bawah untuk zoom rentang waktu
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 text-[11px]">
              <button
                onClick={() => setChartType('area')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  chartType === 'area' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Area
              </button>
              <button
                onClick={() => setChartType('line')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  chartType === 'line' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Line
              </button>
            </div>
          </div>

          {/* Metric toggle chips */}
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {SERIES_META.map((m) => {
              const active = activeMetrics.includes(m.key);
              return (
                <button
                  key={m.key}
                  onClick={() => toggleMetric(m.key)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-slate-600 bg-slate-800/90 text-white'
                      : 'border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: m.color, opacity: active ? 1 : 0.35 }}
                  />
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'area' ? (
                <AreaChart data={chartData}>
                  <defs>
                    {selectedSeries.map((m) => (
                      <linearGradient key={m.key} id={`grad-${m.key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={m.color} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={m.color} stopOpacity={0.0} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullTime || ''
                    }
                  />
                  {selectedSeries.map((m) => (
                    <Area
                      key={m.key}
                      type="monotone"
                      dataKey={m.key}
                      name={`${m.label} (${m.unit})`}
                      stroke={m.color}
                      fill={`url(#grad-${m.key})`}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  ))}
                  {chartData.length > 12 && (
                    <Brush
                      dataKey="label"
                      height={22}
                      stroke="#334155"
                      fill="#0f172a"
                      travellerWidth={8}
                    />
                  )}
                </AreaChart>
              ) : (
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: '#64748b', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullTime || ''
                    }
                  />
                  {selectedSeries.map((m) => (
                    <Line
                      key={m.key}
                      type="monotone"
                      dataKey={m.key}
                      name={`${m.label} (${m.unit})`}
                      stroke={m.color}
                      strokeWidth={2}
                      dot={chartData.length <= 30}
                      isAnimationActive={false}
                    />
                  ))}
                  {chartData.length > 12 && (
                    <Brush
                      dataKey="label"
                      height={22}
                      stroke="#334155"
                      fill="#0f172a"
                      travellerWidth={8}
                    />
                  )}
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800/80 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Stasiun</th>
                <th className="px-3 py-3">Waktu Data</th>
                <th className="px-3 py-3 text-right">PM10</th>
                <th className="px-3 py-3 text-right">PM2.5</th>
                <th className="px-3 py-3 text-right">SO2</th>
                <th className="px-3 py-3 text-right">CO</th>
                <th className="px-3 py-3 text-right">O3</th>
                <th className="px-3 py-3 text-right">NO2</th>
                <th className="px-3 py-3 text-right">Suhu</th>
                <th className="px-3 py-3 text-right">RH</th>
                <th className="px-4 py-3">Diterima</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {visibleTableItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-14 text-center text-slate-500">
                    Tidak ada data AQMS pada filter/rentang waktu ini.
                  </td>
                </tr>
              ) : (
                visibleTableItems.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setDetail(r)}
                    className={`cursor-pointer transition hover:bg-slate-800/40 ${
                      r.is_duplicate ? 'bg-amber-500/[0.03]' : ''
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 font-medium text-sky-300">
                      {r.id_stasiun || '(kosong)'}
                      {r.is_duplicate && (
                        <span className="ml-2 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          DUP
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-300">
                      {r.waktu || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono" title={String(r.payload.pm10)}>
                      {fmt(r.payload.pm10)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono" title={String(r.payload.pm25)}>
                      {fmt(r.payload.pm25)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono" title={String(r.payload.so2)}>
                      {fmt(r.payload.so2)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono" title={String(r.payload.co)}>
                      {fmt(r.payload.co)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono" title={String(r.payload.o3)}>
                      {fmt(r.payload.o3)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono" title={String(r.payload.no2)}>
                      {fmt(r.payload.no2)}
                    </td>
                    <td
                      className="px-3 py-2.5 text-right font-mono text-slate-400"
                      title={String(r.payload.temperature)}
                    >
                      {fmt(r.payload.temperature)}°C
                    </td>
                    <td
                      className="px-3 py-2.5 text-right font-mono text-slate-400"
                      title={String(r.payload.humidity)}
                    >
                      {fmt(r.payload.humidity)}%
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                      {formatTime(r.received_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800/80 bg-slate-950/40 px-4 py-2.5 text-xs text-slate-400">
          <span>
            Total <strong className="text-slate-200 tabular-nums">{total}</strong> record
            {hideDup && ' (DUP disembunyikan)'}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-slate-700/80 p-1 hover:bg-slate-800 disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-700/80 p-1 hover:bg-slate-800 disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Record JSON Modal */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setDetail(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Payload Raw — {detail.id_stasiun}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Waktu: {detail.waktu} · Diterima: {formatTime(detail.received_at)}
                </p>
              </div>
              <button
                onClick={() => setDetail(null)}
                className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-5">
              <pre className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 font-mono text-xs leading-relaxed text-emerald-300">
                {detail.raw_json}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
