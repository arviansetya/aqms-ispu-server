import { useEffect, useState, useCallback } from 'react';
import {
  LayoutDashboard,
  ScrollText,
  Database,
  Radio,
  KeyRound,
  Settings as SettingsIcon,
  HelpCircle,
  Wind,
  LogOut,
} from 'lucide-react';
import { api, formatWaktuNow, withToken } from './api';
import { OverviewStats, RequestLog, Settings } from './types';
import { OverviewPage } from './components/OverviewPage';
import { LogsPage } from './components/LogsPage';
import { HistoryPage } from './components/HistoryPage';
import { StationsPage } from './components/StationsPage';
import { TokensPage } from './components/TokensPage';
import { SettingsPage } from './components/SettingsPage';
import { HelpPage } from './components/HelpPage';
import { LoginPage } from './components/LoginPage';

type Tab = 'overview' | 'logs' | 'history' | 'stations' | 'tokens' | 'settings' | 'help';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [connected, setConnected] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [selectedLog, setSelectedLog] = useState<RequestLog | null>(null);
  const [stationFilter, setStationFilter] = useState('');

  const checkAuth = useCallback(async () => {
    try {
      const st = await api.authStatus();
      setAuthRequired(st.auth_required);
      setAuthenticated(st.authenticated);
    } catch {
      // fallback if server momentarily unreachable
      setAuthRequired(false);
      setAuthenticated(true);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    checkAuth();
    const onUnauth = () => {
      setAuthRequired(true);
      setAuthenticated(false);
    };
    window.addEventListener('mock-ispu-unauthorized', onUnauth);
    return () => window.removeEventListener('mock-ispu-unauthorized', onUnauth);
  }, [checkAuth]);

  const loadOverview = useCallback(async () => {
    if (!authenticated) return;
    try {
      const data = await api.overview();
      setOverview(data);
    } catch {
      // ignore during startup
    }
  }, [authenticated]);

  useEffect(() => {
    if (authenticated) loadOverview();
  }, [authenticated, loadOverview]);

  // Real-time SSE connection
  useEffect(() => {
    if (!authenticated) return;
    const es = new EventSource(withToken('/admin/api/stream'));
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener('connected', () => setConnected(true));
    es.onmessage = () => {
      loadOverview();
      setRefreshSignal((s) => s + 1);
    };
    return () => {
      es.close();
      setConnected(false);
    };
  }, [authenticated, loadOverview]);

  const handleForceExpired = async () => {
    if (!overview) return;
    const updated = await api.updateSettings({
      ...overview.settings,
      force_next_data_expired: !overview.settings.force_next_data_expired,
    });
    setOverview({ ...overview, settings: updated });
  };

  const handleSendSample = async () => {
    const authRes = await api.simulateSend('auth', {
      username: 'user_stasiun',
      password: 'password_stasiun',
    });
    let tok = overview?.settings.static_token || 'MOCK-TOKEN-XYZ-12345';
    if (
      typeof authRes.response === 'object' &&
      authRes.response !== null &&
      'token' in authRes.response &&
      (authRes.response as { token?: string }).token
    ) {
      tok = (authRes.response as { token: string }).token;
    }

    await api.simulateSend(
      'aqmdata',
      {
        id_stasiun: 'STASIUN_01',
        waktu: formatWaktuNow(),
        pm10: Number((35 + Math.random() * 25).toFixed(2)),
        pm25: Number((18 + Math.random() * 18).toFixed(2)),
        so2: Number((8 + Math.random() * 12).toFixed(2)),
        co: Number((0.8 + Math.random() * 1.4).toFixed(2)),
        o3: Number((22 + Math.random() * 18).toFixed(2)),
        no2: Number((12 + Math.random() * 14).toFixed(2)),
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
      },
      tok,
    );
    loadOverview();
    setRefreshSignal((s) => s + 1);
  };

  const mainNav: { id: Tab; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'logs', label: 'Request Logs', icon: ScrollText, badge: overview?.total_requests },
    { id: 'history', label: 'Data History', icon: Database, badge: overview?.total_records },
    { id: 'stations', label: 'Stations', icon: Radio, badge: overview?.active_stations },
    { id: 'tokens', label: 'Tokens', icon: KeyRound, badge: overview?.active_tokens },
  ];

  const systemNav: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
    { id: 'help', label: 'Help & Guide', icon: HelpCircle },
  ];

  const titles: Record<Tab, { title: string; desc: string }> = {
    overview: {
      title: 'Overview',
      desc: 'Monitoring trafik dan integrasi AQMS ISPU Server secara real-time.',
    },
    logs: {
      title: 'Request Logs',
      desc: 'Inspeksi header, payload JSON, response, dan validasi setiap request masuk.',
    },
    history: {
      title: 'Data History',
      desc: 'Riwayat data sensor AQMS lengkap dengan tren polutan dan export Excel.',
    },
    stations: {
      title: 'Stations',
      desc: 'Status dan pembacaan parameter terbaru dari masing-masing id_stasiun.',
    },
    tokens: {
      title: 'Tokens',
      desc: 'Pantau masa berlaku token dan uji skenario Token Kadaluwarsa.',
    },
    settings: {
      title: 'Settings & Simulator',
      desc: 'Konfigurasi perilaku server secara runtime tanpa perlu restart.',
    },
    help: {
      title: 'Help & Integration Guide',
      desc: 'Panduan lengkap menghubungkan HAWA AQMS dan contoh kode integrasi.',
    },
  };

  const simActive =
    overview?.settings.force_next_data_expired ||
    overview?.settings.data_simulation_mode !== 'normal' ||
    overview?.settings.auth_simulation_mode !== 'normal' ||
    (overview?.settings.delay_ms ?? 0) > 0;

  const renderNavBtn = (item: {
    id: Tab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }) => {
    const Icon = item.icon;
    const active = tab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => {
          setTab(item.id);
          if (item.id !== 'logs' && item.id !== 'history') setStationFilter('');
        }}
        className={`group flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium transition ${
          active
            ? 'bg-sky-500/12 text-sky-300 ring-1 ring-inset ring-sky-500/25'
            : 'text-slate-400 hover:bg-slate-900/90 hover:text-slate-100'
        }`}
      >
        <span className="flex items-center gap-2.5">
          <Icon className={`h-4 w-4 ${active ? 'text-sky-400' : 'text-slate-500 group-hover:text-slate-300'}`} />
          {item.label}
        </span>
        {typeof item.badge === 'number' && item.badge > 0 && (
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              active ? 'bg-sky-500/20 text-sky-200' : 'bg-slate-800/90 text-slate-400'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xs text-slate-400">
        Memuat dashboard...
      </div>
    );
  }

  if (authRequired && !authenticated) {
    return (
      <LoginPage
        onSuccess={() => {
          setAuthenticated(true);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-slate-800/70 bg-[#050a18]">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/25 to-emerald-500/20 text-sky-300 ring-1 ring-inset ring-sky-400/30">
            <Wind className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-white">
              AQMS ISPU Server
            </div>
            <div className="truncate text-[11px] text-slate-500">Monitoring &amp; API</div>
          </div>
        </div>

        <nav className="flex-1 space-y-6 px-3 py-2">
          <div>
            <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-600">
              Monitoring
            </div>
            <div className="space-y-0.5">{mainNav.map(renderNavBtn)}</div>
          </div>

          <div>
            <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-600">
              Sistem
            </div>
            <div className="space-y-0.5">{systemNav.map(renderNavBtn)}</div>
          </div>
        </nav>

        <div className="space-y-2 border-t border-slate-800/70 p-3.5">
          <div className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-slate-900/50 px-3 py-2">
            <span className="flex items-center gap-2 text-xs text-slate-300">
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]' : 'bg-rose-500'
                }`}
              />
              {connected ? 'Live' : 'Offline'}
            </span>
            <span className="font-mono text-[10px] text-slate-500">:8081</span>
          </div>
          {authRequired && (
            <button
              onClick={async () => {
                await api.logout();
                setAuthenticated(false);
                setOverview(null);
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-xs text-slate-400 transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-x-hidden">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/70 bg-slate-950/80 px-6 py-4 backdrop-blur-xl">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              {titles[tab].title}
            </h1>
            <p className="text-xs text-slate-400">{titles[tab].desc}</p>
          </div>
          <div className="flex items-center gap-2">
            {simActive && (
              <button
                onClick={() => setTab('settings')}
                className="flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                Simulasi Aktif
              </button>
            )}
            <button
              onClick={() => setTab('help')}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-700 hover:text-white"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Guide
            </button>
          </div>
        </header>

        <div className="mx-auto max-w-7xl p-6">
          {tab === 'overview' && (
            <OverviewPage
              overview={overview}
              onForceExpired={handleForceExpired}
              onSendSample={handleSendSample}
              onSelectLog={(l) => {
                setSelectedLog(l);
                setTab('logs');
              }}
              onNavigate={(t) => setTab(t as Tab)}
            />
          )}
          {tab === 'logs' && (
            <LogsPage
              refreshSignal={refreshSignal}
              initialStation={stationFilter}
              selectedLog={selectedLog}
              onSelectLog={setSelectedLog}
            />
          )}
          {tab === 'history' && (
            <HistoryPage refreshSignal={refreshSignal} initialStation={stationFilter} />
          )}
          {tab === 'stations' && (
            <StationsPage
              stations={overview?.stations ?? []}
              onFilterLogs={(st) => {
                setStationFilter(st);
                setTab('logs');
              }}
              onFilterHistory={(st) => {
                setStationFilter(st);
                setTab('history');
              }}
            />
          )}
          {tab === 'tokens' && <TokensPage refreshSignal={refreshSignal} />}
          {tab === 'settings' && (
            <SettingsPage
              settings={overview?.settings ?? null}
              onSettingsUpdated={(s: Settings) => {
                if (overview) setOverview({ ...overview, settings: s });
              }}
            />
          )}
          {tab === 'help' && <HelpPage />}
        </div>
      </main>
    </div>
  );
}
