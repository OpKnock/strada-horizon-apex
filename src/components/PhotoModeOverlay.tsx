import { Camera, Download, Eye, EyeOff, X } from 'lucide-react';
import type { PhotoGradeId, PhotoModeState } from '../engine/sliceTypes';

interface Props {
  state: PhotoModeState;
  onChange: (partial: Partial<PhotoModeState>) => void;
  onOrbit: (dAz: number, dPitch: number, dRadius?: number) => void;
  onExport: () => void;
  onExit: () => void;
}

const GRADES: Array<{ id: PhotoGradeId; label: string }> = [
  { id: 'dusk', label: 'Cinematic Dusk' },
  { id: 'kodachrome', label: 'Kodachrome' },
  { id: 'midnight', label: 'Midnight Neon' },
  { id: 'raw', label: 'Raw HDR' },
];

export function PhotoModeOverlay({ state, onChange, onOrbit, onExport, onExit }: Props) {
  return (
    <div className="safe-hud-inset pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      {/* Interactive invisible orbit surface */}
      <div
        className="touch-surface pointer-events-auto fixed inset-0 -z-10 cursor-grab active:cursor-grabbing"
        onPointerMove={(e) => {
          if (e.buttons !== 1) return;
          onOrbit(-e.movementX * 0.008, e.movementY * 0.006, 0);
        }}
        onWheel={(e) => onOrbit(0, 0, e.deltaY * 0.006)}
      />

      {!state.hideUi ? (
        <>
          <div className="pointer-events-auto flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-black/50 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200 backdrop-blur-md">
              <Camera className="h-3.5 w-3.5" />
              Photo Mode · Drag to Orbit · Scroll to Zoom
            </div>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md hover:border-amber-200"
            >
              <X className="h-3.5 w-3.5" />
              Exit [P]
            </button>
          </div>

          <div className="pointer-events-auto mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-2xl border border-white/15 bg-black/58 p-4 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap gap-3">
              <label className="min-w-[110px] flex-1 text-[10px]">
                <div className="mb-1 flex justify-between text-zinc-300">
                  <span>FOV</span>
                  <span className="font-telemetry text-amber-200">{Math.round(state.fov)}°</span>
                </div>
                <input
                  type="range"
                  min={22}
                  max={82}
                  value={state.fov}
                  onChange={(e) => onChange({ fov: Number(e.target.value) })}
                  className="h-1.5 w-full accent-amber-300"
                />
              </label>

              <label className="min-w-[110px] flex-1 text-[10px]">
                <div className="mb-1 flex justify-between text-zinc-300">
                  <span>Roll</span>
                  <span className="font-telemetry text-amber-200">{state.rollDeg.toFixed(0)}°</span>
                </div>
                <input
                  type="range"
                  min={-25}
                  max={25}
                  value={state.rollDeg}
                  onChange={(e) => onChange({ rollDeg: Number(e.target.value) })}
                  className="h-1.5 w-full accent-amber-300"
                />
              </label>

              <div className="flex flex-wrap gap-1.5">
                {GRADES.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onChange({ grade: g.id })}
                    className={`rounded-lg border px-2.5 py-1 text-[9px] font-semibold uppercase ${
                      state.grade === g.id ? 'border-amber-200 bg-amber-300/20 text-amber-100' : 'border-white/15 bg-white/[0.04] text-zinc-300'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 0 as const, label: 'Deep' },
                  { id: 1 as const, label: 'ƒ/2.8' },
                  { id: 2 as const, label: 'ƒ/1.4' },
                ]).map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() => onChange({ aperture: ap.id })}
                    className={`rounded-lg border px-2 py-1 text-[9px] font-semibold ${
                      (state.aperture ?? 0) === ap.id ? 'border-sky-300 bg-sky-400/20 text-sky-100' : 'border-white/15 bg-white/[0.04] text-zinc-300'
                    }`}
                  >
                    {ap.label}
                  </button>
                ))}
                {(state.aperture ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange({ focus: (state.focus ?? 0) === 0 ? 1 : 0 })}
                    className="rounded-lg border border-white/20 bg-white/[0.08] px-2 py-1 text-[9px] font-semibold text-zinc-100"
                  >
                    Focus: {(state.focus ?? 0) === 0 ? 'Car' : 'Vista'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onChange({ hideUi: true })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.06] px-3 text-[10px] font-semibold uppercase text-zinc-100"
              >
                <EyeOff className="h-3.5 w-3.5" />
                Hide
              </button>
              <button
                type="button"
                onClick={onExport}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-300 px-3.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1a1309]"
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </button>
            </div>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => onChange({ hideUi: false })}
          className="pointer-events-auto ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-[10px] font-semibold text-white backdrop-blur-md"
        >
          <Eye className="h-3.5 w-3.5" />
          Show UI
        </button>
      )}
    </div>
  );
}
