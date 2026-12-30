import { useEffect, useState, useCallback } from 'react';
import { KeyRound, RefreshCw, Copy, Check, Clock, Ban } from 'lucide-react';
import { api, formatTime } from '../api';
import { TokenRecord } from '../types';

interface Props {
  refreshSignal: number;
}

export function TokensPage({ refreshSignal }: Props) {
  const [tokens, setTokens] = useState<TokenRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.tokens();
      setTokens(res || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  const copy = (id: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const expire = async (id: string) => {
    await api.expireToken(id);
    load();
  };

  const revoke = async (id: string) => {
    await api.revokeToken(id);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/50 px-5 py-4">
        <p className="text-xs text-slate-400">
          Klik <strong className="text-amber-300">Expire</strong> untuk memicu pesan{' '}
          <code className="text-amber-200">"Token Kadaluwarsa"</code> (uji auto re-auth HAWA AQMS).
        </p>
        <button
          onClick={load}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800/80 bg-slate-950/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Token</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Expires At</th>
                <th className="px-4 py-3 text-right">Hits</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {tokens.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-14 text-center text-slate-500">
                    <KeyRound className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                    Belum ada token diterbitkan.
                  </td>
                </tr>
              ) : (
                tokens.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/35">
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          t.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : t.status === 'expired'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-sky-300">
                      <div className="flex items-center gap-1.5">
                        <span className="max-w-[200px] truncate">{t.token}</span>
                        <button
                          onClick={() => copy(t.id, t.token)}
                          className="text-slate-500 hover:text-white"
                        >
                          {copiedId === t.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-200">{t.username || '-'}</td>
                    <td className="px-4 py-2.5 text-slate-400">{t.mode}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                      {formatTime(t.expires_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-200">
                      {t.hit_count}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {t.status === 'active' && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => expire(t.id)}
                            className="flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20"
                          >
                            <Clock className="h-3 w-3" /> Expire
                          </button>
                          <button
                            onClick={() => revoke(t.id)}
                            className="flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                          >
                            <Ban className="h-3 w-3" /> Revoke
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
