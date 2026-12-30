import { useEffect, useState, useCallback } from 'react';
import {
  Search,
  Trash2,
  RefreshCw,
  X,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
} from 'lucide-react';
import { api, formatTime } from '../api';
import { RequestLog } from '../types';

interface Props {
  refreshSignal: number;
  initialStation?: string;
  selectedLog: RequestLog | null;
  onSelectLog: (log: RequestLog | null) => void;
}

export function LogsPage({
  refreshSignal,
  initialStation = '',
  selectedLog,
  onSelectLog,
}: Props) {
  const [items, setItems] = useState<RequestLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [endpoint, setEndpoint] = useState('');
  const [status, setStatus] = useState('');
  const [stasiun, setStasiun] = useState(initialStation);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const limit = 20;

  useEffect(() => {
    setStasiun(initialStation);
    setPage(1);
  }, [initialStation]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.logs({ endpoint, status, stasiun, q, page, limit });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } finally {
      setLoading(false);
    }
  }, [endpoint, status, stasiun, q, page]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const handleClear = async () => {
    if (!confirm('Hapus semua request logs?')) return;
    await api.clearLogs();
    onSelectLog(null);
    load();
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Cari pesan, stasiun, payload..."
              className="w-60 rounded-xl border border-slate-800 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={endpoint}
            onChange={(e) => {
              setEndpoint(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="">Semua Endpoint</option>
            <option value="/auth">/api/v1/auth</option>
            <option value="/aqmdata">/api/v1/aqmdata</option>
          </select>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="">Semua Status</option>
            <option value="success">Sukses (status=1)</option>
            <option value="error">Gagal (status=0)</option>
            <option value="401">401 Unauthorized</option>
            <option value="400">400 Bad Request</option>
            <option value="409">409 Conflict</option>
            <option value="429">429 Rate Limit</option>
            <option value="500">500 Server Error</option>
          </select>
          {stasiun && (
            <button
              onClick={() => setStasiun('')}
              className="flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-1 text-xs text-sky-300 ring-1 ring-inset ring-sky-500/30"
            >
              {stasiun} <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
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
            title="Hapus semua log"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800/80 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Stasiun / User</th>
                <th className="px-4 py-3">Pesan</th>
                <th className="px-4 py-3 text-right">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-14 text-center text-slate-500">
                    Tidak ada log request yang sesuai filter.
                  </td>
                </tr>
              ) : (
                items.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => onSelectLog(l)}
                    className={`cursor-pointer transition hover:bg-slate-800/40 ${
                      selectedLog?.id === l.id ? 'bg-sky-500/10' : ''
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                      {formatTime(l.timestamp)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            l.api_status === 1
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {l.http_status}
                        </span>
                        {l.simulated && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            SIM
                          </span>
                        )}
                        {l.issues && l.issues.length > 0 && (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-sky-300">
                      {l.endpoint}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-200">
                      {l.id_stasiun || l.username || '-'}
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-slate-300">
                      {l.message}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-400">
                      {l.latency_ms} ms
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800/80 bg-slate-950/40 px-4 py-2.5 text-xs text-slate-400">
          <span>
            Total <strong className="text-slate-200 tabular-nums">{total}</strong> log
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

      {/* Detail Drawer */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => onSelectLog(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-sky-300">
                    {selectedLog.method}
                  </span>
                  <span className="font-mono text-sm font-semibold text-white">
                    {selectedLog.endpoint}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold ${
                      selectedLog.api_status === 1
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    HTTP {selectedLog.http_status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {formatTime(selectedLog.timestamp)} · {selectedLog.client_ip || '-'} ·{' '}
                  {selectedLog.latency_ms} ms
                </p>
              </div>
              <button
                onClick={() => onSelectLog(null)}
                className="rounded-lg border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
              {selectedLog.simulated && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-amber-200">
                  Response berasal dari <strong>Simulasi</strong>: {selectedLog.sim_reason}
                </div>
              )}

              {selectedLog.issues && selectedLog.issues.length > 0 && (
                <div className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" /> Catatan Validasi Payload
                  </div>
                  {selectedLog.issues.map((iss, idx) => (
                    <div key={idx} className="text-slate-300">
                      <span
                        className={`mr-1.5 rounded px-1 py-0.5 text-[10px] uppercase ${
                          iss.severity === 'error'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {iss.severity}
                      </span>
                      <span className="font-mono text-sky-300">{iss.field}</span>: {iss.message}
                    </div>
                  ))}
                </div>
              )}

              <div>
                <div className="mb-1.5 font-semibold text-slate-300">Request Headers</div>
                <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(selectedLog.headers, null, 2)}
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between font-semibold text-slate-300">
                  <span>Request Body</span>
                  <button
                    onClick={() => copyText('req', selectedLog.request_body)}
                    className="flex items-center gap-1 text-[11px] font-normal text-sky-400 hover:text-sky-300"
                  >
                    {copied === 'req' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 font-mono text-[11px] text-emerald-300">
                  {selectedLog.request_body || '(kosong)'}
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between font-semibold text-slate-300">
                  <span>Response Body</span>
                  <button
                    onClick={() => copyText('res', selectedLog.response_body)}
                    className="flex items-center gap-1 text-[11px] font-normal text-sky-400 hover:text-sky-300"
                  >
                    {copied === 'res' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 font-mono text-[11px] text-sky-300">
                  {selectedLog.response_body}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
