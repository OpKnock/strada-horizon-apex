import { Pause, Play, X } from 'lucide-react';
import type { ReplayCameraId, ReplayState } from '../engine/sliceTypes';

interface Props {
  state: ReplayState;
  onChange: (partial: Partial<ReplayState>) => void;
  onExit: () => void;
}

const CAMS: Array<{ id: ReplayCameraId; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'heli', label: 'Heli' },
  { id: 'trackside', label: 'Trackside' },
  { id: 'hood', label: 'Hood' },
];
const SPEEDS: Array<0.25 | 0.5 | 1> = [0.25, 0.5, 1];

export function ReplayOverlay({ state, onChange, onExit }: Props) {
  return (
    <div className="safe-hud-inset pointer-events-none fixed inset-0 z-30 flex flex-col justify-between">
      <div className="pointer-events-auto flex items-center justify-between">
        <div className="rounded-full border border-amber-200/35 bg-black/55 px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200 backdrop-blur-md">
          Replay Theater · {state.durationS.toFixed(1)}s Captured
        </div>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md"
        >
          <X className="h-3.5 w-3.5" />
          Exit
        </button>
      </div>

      <div className="pointer-events-auto mx-auto w-full max-w-2xl rounded-2xl border border-white/15 bg-black/62 p-4 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChange({ playing: !state.playing })}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-300 text-[#1a1309]"
            aria-label={state.playing ? 'Pause replay' : 'Play replay'}
          >
            {state.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.002}
            value={state.cursor}
            onChange={(e) => onChange({ cursor: Number(e.target.value), playing: false })}
            className="h-1.5 flex-1 accent-amber-300"
          />
          <span className="font-telemetry text-[10px] text-amber-200 tabular-nums">
            {(state.cursor * state.durationS).toFixed(1)}s
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {CAMS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onChange({ camera: c.id })}
                className={`rounded-lg border px-2.5 py-1 text-[9px] font-semibold uppercase ${
                  state.camera === c.id ? 'border-amber-200 bg-amber-300/20 text-amber-100' : 'border-white/15 bg-white/[0.04] text-zinc-300'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onChange({ speed: sp })}
                className={`rounded-lg border px-2.5 py-1 font-telemetry text-[9px] font-bold ${
                  state.speed === sp ? 'border-amber-200 bg-amber-300/20 text-amber-100' : 'border-white/15 bg-white/[0.04] text-zinc-300'
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
