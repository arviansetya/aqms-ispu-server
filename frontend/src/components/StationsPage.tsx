import { Radio, ArrowRight, Thermometer, Droplets, Wind } from 'lucide-react';
import { StationSummary } from '../types';
import { formatTime } from '../api';

interface Props {
  stations: StationSummary[];
  onFilterLogs: (stasiun: string) => void;
  onFilterHistory: (stasiun: string) => void;
}

const fmt = (v: number) => {
  if (typeof v !== 'number' || Number.isNaN(v)) return '-';
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
};

export function StationsPage({ stations, onFilterLogs, onFilterHistory }: Props) {
  if (!stations.length) {
    return (
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-14 text-center">
        <Radio className="mx-auto h-9 w-9 text-slate-600" />
        <h3 className="mt-3 text-sm font-semibold text-white">Belum ada stasiun terdaftar</h3>
        <p className="mt-1 text-xs text-slate-400">
          Stasiun muncul otomatis setelah HAWA AQMS mengirim data ke{' '}
          <code className="text-sky-300">/api/v1/aqmdata</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {stations.map((s) => {
        const p = s.latest;
        const pollutants = [
          { label: 'PM10', val: p.pm10, stat: p.stat_pm10 },
          { label: 'PM2.5', val: p.pm25, stat: p.stat_pm25 },
          { label: 'SO2', val: p.so2, stat: p.stat_so2 },
          { label: 'CO', val: p.co, stat: p.stat_co },
          { label: 'O3', val: p.o3, stat: p.stat_o3 },
          { label: 'NO2', val: p.no2, stat: p.stat_no2 },
          { label: 'HC', val: p.hc, stat: p.stat_hc },
        ];
        return (
          <div
            key={s.id_stasiun}
            className="flex flex-col gap-4 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                  <h3 className="font-mono text-base font-semibold text-white">
                    {s.id_stasiun}
                  </h3>
                </div>
                <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  Terakhir kirim {formatTime(s.last_seen)}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-sm font-semibold text-sky-300">
                  {s.total_records} data
                </div>
                {s.duplicates > 0 && (
                  <div className="text-[11px] text-amber-300">{s.duplicates} duplikat</div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {pollutants.map((it) => (
                <div
                  key={it.label}
                  title={`${it.label}: ${it.val}`}
                  className={`min-w-0 rounded-xl border p-2 text-center ${
                    it.stat === 1
                      ? 'border-slate-700/80 bg-slate-950/70'
                      : 'border-slate-800/60 bg-slate-950/30 opacity-50'
                  }`}
                >
                  <div className="text-[10px] font-medium text-slate-400">{it.label}</div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-white tabular-nums">
                    {fmt(it.val)}
                  </div>
                  <div
                    className={`mt-0.5 text-[9px] ${
                      it.stat === 1 ? 'text-emerald-400/90' : 'text-slate-500'
                    }`}
                  >
                    {it.stat === 1 ? 'ON' : 'OFF'}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-3.5 text-xs text-slate-300">
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="flex items-center gap-1.5" title={String(p.temperature)}>
                  <Thermometer className="h-3.5 w-3.5 text-amber-400" /> {fmt(p.temperature)}°C
                </span>
                <span className="flex items-center gap-1.5" title={String(p.humidity)}>
                  <Droplets className="h-3.5 w-3.5 text-sky-400" /> {fmt(p.humidity)}%
                </span>
                <span className="flex items-center gap-1.5" title={`ws: ${p.ws}, wd: ${p.wd}`}>
                  <Wind className="h-3.5 w-3.5 text-teal-400" /> {fmt(p.ws)} m/s ({fmt(p.wd)}°)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onFilterHistory(s.id_stasiun)}
                  className="flex items-center gap-1 rounded-lg bg-slate-800/90 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  History <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  onClick={() => onFilterLogs(s.id_stasiun)}
                  className="flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25"
                >
                  Logs <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
