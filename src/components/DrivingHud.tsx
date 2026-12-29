import { useEffect, useMemo, useRef } from 'react';
import { MapPin } from 'lucide-react';
import type { HybridBridge } from '../engine/HybridBridge';
import type { SliceHudState } from '../engine/sliceTypes';

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
}

/** Bottom-left frameless 3D-perspective GPS minimap (zero circle border, zero card box!) */
function PerspectiveGpsMap({ hud }: { hud: SliceHudState }) {
  const pts = hud.minimap;
  if (pts.length < 2) return null;

  const cos = Math.cos(hud.heading);
  const sin = Math.sin(hud.heading);
  const scale = 0.72;
  const cx = 86;
  const cy = 112;

  const project = (x: number, z: number) => {
    const dx = x - hud.playerX;
    const dz = z - hud.playerZ;
    const lx = dx * cos + dz * sin;
    const ly = dx * sin - dz * cos;
    return { x: cx + lx * scale, y: cy - ly * scale };
  };

  const fullPath = pts
    .map((p, i) => {
      const q = project(p.x, p.z);
      return `${i === 0 ? 'M' : 'L'}${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    })
    .join(' ');

  // Ahead segment highlighted in glowing electric cyan
  const aheadPts = pts.slice(2, Math.min(pts.length, 13));
  const aheadPath = aheadPts
    .map((p, i) => {
      const q = project(p.x, p.z);
      return `${i === 0 ? 'M' : 'L'}${q.x.toFixed(1)},${q.y.toFixed(1)}`;
    })
    .join(' ');

  const markerPt = aheadPts.length > 4 ? project(aheadPts[aheadPts.length - 1].x, aheadPts[aheadPts.length - 1].z) : null;
  const remKm = hud.totalKm !== null ? Math.max(0, hud.totalKm - hud.distanceKm) : hud.distanceKm;

  return (
    <div className="pointer-events-none fixed bottom-6 left-7 z-20 flex flex-col items-start gap-1">
      <div
        className="relative h-[132px] w-[172px]"
        style={{ perspective: '420px' }}
      >
        <svg
          viewBox="0 0 172 132"
          className="h-full w-full overflow-visible"
          style={{
            transform: 'rotateX(48deg)',
            transformOrigin: '50% 85%',
          }}
        >
          {/* Ambient nearby road outline in crisp slate-white */}
          <path d={fullPath} fill="none" stroke="rgba(226,232,240,0.28)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <path d={fullPath} fill="none" stroke="rgba(248,250,252,0.52)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          {/* Active route / upcoming turn in glowing electric cyan */}
          <path
            d={aheadPath}
            fill="none"
            stroke="#38e8ff"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle upcoming landmark / checkpoint dot */}
          {markerPt && (
            <circle cx={markerPt.x} cy={markerPt.y} r="3.6" fill="#ffffff" stroke="#38e8ff" strokeWidth="2" />
          )}
          {/* Crisp white directional player triangle pinned near lower center */}
          <polygon
            points={`${cx},${cy - 9} ${cx - 6.5},${cy + 6} ${cx},${cy + 2.5} ${cx + 6.5},${cy + 6}`}
            fill="#ffffff"
          />
        </svg>
      </div>
      <div className="flex items-center gap-1.5 rounded-md bg-[#0a0e14]/78 px-2 py-0.5 text-[11px] font-bold tracking-wider text-white">
        <MapPin className="h-3.5 w-3.5 text-[#38e8ff]" />
        <span className="font-telemetry text-[#e0fbff]">{remKm.toFixed(1)} km</span>
        <span className="text-[9px] font-semibold uppercase tracking-widest text-white/60">
          · {hud.lanes}L · {hud.sectionName}
        </span>
      </div>
    </div>
  );
}

const TACH_CX = 112;
const TACH_CY = 108;
const TACH_R = 82;
const TACH_START = 138;
const TACH_SWEEP = 264;
const BOOST_CX = 48;
const BOOST_CY = 48;
const BOOST_R = 34;
const BOOST_START = 128;
const BOOST_SWEEP = 196;

function polarAt(cx: number, cy: number, deg: number, r: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r };
}

function makeArc(cx: number, cy: number, a0: number, a1: number, r: number) {
  const p0 = polarAt(cx, cy, a0, r);
  const p1 = polarAt(cx, cy, a1, r);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${p0.x.toFixed(1)},${p0.y.toFixed(1)} A${r},${r} 0 ${large} 1 ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
}

/** Bottom-right frameless analog-arc tachometer + secondary Boost/Drift energy gauge (direct DOM ref needles, zero blur/drop-shadow) */
function AnalogTachCluster({ hud, engine }: { hud: SliceHudState; engine?: HybridBridge | null }) {
  const rpmNeedleRef = useRef<SVGGElement | null>(null);
  const boostNeedleRef = useRef<SVGGElement | null>(null);

  const maxRpmDisp = 10000;
  const frac = Math.max(0, Math.min(1, hud.rpm / maxRpmDisp));
  const redlineFrac = Math.min(1, hud.redlineRpm / maxRpmDisp);
  const boost = Math.max(0, Math.min(1, hud.boostCharge ?? 0.25));

  // Direct DOM transform updates for smooth analog needles without extra React re-renders
  useEffect(() => {
    if (!engine) return undefined;
    engine.subscribeNeedles((rpmVal, _redline, boostVal) => {
      const rFrac = Math.max(0, Math.min(1, rpmVal / maxRpmDisp));
      const bFrac = Math.max(0, Math.min(1, boostVal));
      if (rpmNeedleRef.current) {
        rpmNeedleRef.current.style.transform = `rotate(${(TACH_START + rFrac * TACH_SWEEP).toFixed(1)}deg)`;
      }
      if (boostNeedleRef.current) {
        boostNeedleRef.current.style.transform = `rotate(${(BOOST_START + bFrac * BOOST_SWEEP).toFixed(1)}deg)`;
      }
    });
    return () => engine.subscribeNeedles(null);
  }, [engine]);

  const staticTicks = useMemo(() => (
    Array.from({ length: 21 }).map((_, i) => {
      const f = i / 20;
      const deg = TACH_START + f * TACH_SWEEP;
      const major = i % 2 === 0;
      const pIn = polarAt(TACH_CX, TACH_CY, deg, TACH_R - (major ? 12 : 7));
      const pOut = polarAt(TACH_CX, TACH_CY, deg, TACH_R - 1);
      const pTxt = polarAt(TACH_CX, TACH_CY, deg, TACH_R - 24);
      return { i, f, major, pIn, pOut, pTxt };
    })
  ), []);

  const staticBaseArc = useMemo(() => makeArc(TACH_CX, TACH_CY, TACH_START, TACH_START + TACH_SWEEP, TACH_R), []);
  const staticBoostArc = useMemo(() => makeArc(BOOST_CX, BOOST_CY, BOOST_START, BOOST_START + BOOST_SWEEP, BOOST_R), []);
  const redlineArc = useMemo(() => makeArc(TACH_CX, TACH_CY, TACH_START + redlineFrac * TACH_SWEEP, TACH_START + TACH_SWEEP, TACH_R), [redlineFrac]);

  const initialRpmDeg = TACH_START + frac * TACH_SWEEP;
  const initialBoostDeg = BOOST_START + boost * BOOST_SWEEP;
  const gearLabel = hud.gear === -1 ? 'R' : String(hud.gear);

  return (
    <div className="pointer-events-none fixed bottom-5 right-7 z-20 flex items-end gap-1.5 select-none">
      {/* Compact secondary Boost / Drift Energy half-arc gauge */}
      <div className="relative mb-2 h-[96px] w-[96px]">
        <svg viewBox="0 0 96 96" className="h-full w-full overflow-visible">
          <path d={staticBoostArc} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="4" strokeLinecap="round" />
          <path
            d={makeArc(BOOST_CX, BOOST_CY, BOOST_START, BOOST_START + boost * BOOST_SWEEP, BOOST_R)}
            fill="none"
            stroke="#38e8ff"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <g
            ref={boostNeedleRef}
            style={{ transformOrigin: `${BOOST_CX}px ${BOOST_CY}px`, transform: `rotate(${initialBoostDeg.toFixed(1)}deg)` }}
          >
            <line
              x1={BOOST_CX} y1={BOOST_CY} x2={BOOST_CX + (BOOST_R - 7)} y2={BOOST_CY}
              stroke="#ff5b2e" strokeWidth="2.2" strokeLinecap="round"
            />
          </g>
          <circle cx={BOOST_CX} cy={BOOST_CY} r="3.5" fill="#e2e8f0" />
          <text x={BOOST_CX} y={BOOST_CY + 24} textAnchor="middle" fill="rgba(226,232,240,0.82)" fontSize="8" fontWeight="700" letterSpacing="1.6">
            DRIFT
          </text>
        </svg>
      </div>

      {/* Main frameless Analog-Arc RPM Gauge (0..10 x1000 RPM) */}
      <div className="relative h-[196px] w-[224px]">
        <svg viewBox="0 0 224 196" className="h-full w-full overflow-visible">
          <circle cx={TACH_CX} cy={TACH_CY} r={TACH_R + 4} fill="rgba(10,14,20,0.48)" />
          {/* Outer subtle ring & crimson redline arc */}
          <path d={staticBaseArc} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2.2" />
          <path d={redlineArc} fill="none" stroke="#ff2a3c" strokeWidth="4.5" strokeLinecap="round" />

          {/* Cached radial tick marks & 0..10 numerals */}
          {staticTicks.map(({ i, f, major, pIn, pOut, pTxt }) => {
            const isRed = f >= redlineFrac - 0.01;
            return (
              <g key={i}>
                <line
                  x1={pIn.x} y1={pIn.y} x2={pOut.x} y2={pOut.y}
                  stroke={isRed ? '#ff3344' : major ? '#ffffff' : 'rgba(255,255,255,0.45)'}
                  strokeWidth={major ? 2.1 : 1.1}
                />
                {major && (
                  <text
                    x={pTxt.x} y={pTxt.y + 3.5}
                    textAnchor="middle"
                    fill={isRed ? '#ff5c6a' : 'rgba(255,255,255,0.92)'}
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="ui-monospace, monospace"
                  >
                    {i / 2}
                  </text>
                )}
              </g>
            );
          })}

          {/* Active RPM sweep arc */}
          <path
            d={makeArc(TACH_CX, TACH_CY, TACH_START, initialRpmDeg, TACH_R + 3.5)}
            fill="none"
            stroke={frac > redlineFrac - 0.05 ? '#ff2d3e' : '#ff6b2b'}
            strokeWidth="2.8"
            strokeLinecap="round"
          />

          {/* Glowing red-orange rotating needle driven via DOM ref.style.transform */}
          <g
            ref={rpmNeedleRef}
            style={{ transformOrigin: `${TACH_CX}px ${TACH_CY}px`, transform: `rotate(${initialRpmDeg.toFixed(1)}deg)` }}
          >
            <line
              x1={TACH_CX - 14} y1={TACH_CY} x2={TACH_CX + (TACH_R - 14)} y2={TACH_CY}
              stroke="#ff3d1f"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>
          <circle cx={TACH_CX} cy={TACH_CY} r="6.5" fill="#101826" stroke="#f8fafc" strokeWidth="2" />
        </svg>

        {/* Solid translucent dark digital KM/H pill (zero backdrop-filter stall on iGPU) */}
        <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-sky-300/25 bg-[#0a0e14]/82 px-3.5 py-1">
          <div className="flex flex-col items-end leading-none">
            <span className="font-telemetry text-[28px] font-extrabold tracking-tight text-white">
              {Math.round(hud.speedKmh)}
            </span>
            <span className="text-[7px] font-bold uppercase tracking-[0.22em] text-sky-200/75">KM/H</span>
          </div>
          <div className="h-7 w-[1px] bg-white/15" />
          <div className={`flex h-7 w-7 items-center justify-center rounded-md font-display text-base font-black ${
            hud.gear === -1 ? 'bg-amber-400/25 text-amber-200' : 'bg-white/10 text-white'
          }`}>
            {gearLabel}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Bare minimal floating white text stage readout at top-right (NO opaque card box!) */
function StageReadout({ hud }: { hud: SliceHudState }) {
  return (
    <div className="pointer-events-none fixed right-7 top-16 z-20 flex flex-col items-end text-right select-none">
      <div className="font-display text-[11px] font-extrabold uppercase tracking-[0.26em] text-white/95">
        {hud.routeTitle || hud.sectionName}
      </div>
      <div className="mt-0.5 flex items-baseline gap-3 font-telemetry text-xs font-bold text-white/90">
        {hud.checkpoint.active ? (
          <>
            <span className={hud.checkpoint.timerS < 10 ? 'text-rose-400' : 'text-amber-300'}>
              {hud.checkpoint.timerS.toFixed(1)}s
            </span>
            <span className="text-white/75">
              CP {hud.checkpoint.gateIndex}/{hud.checkpoint.totalGates ?? '∞'}
            </span>
          </>
        ) : (
          <span>{formatClock(hud.elapsedS)}</span>
        )}
        {hud.raceStatus && hud.raceStatus.totalCars > 1 && (
          <span className="text-sky-300">
            P{hud.raceStatus.position}/{hud.raceStatus.totalCars}
          </span>
        )}
        {hud.raceStatus?.bestTimeS != null && hud.gameMode === 'timeTrial' && (
          <span className="text-emerald-300">BEST {formatClock(hud.raceStatus.bestTimeS)}</span>
        )}
      </div>
      {hud.reversingRoute && (
        <div className="mt-1.5 rounded bg-[#362607]/85 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-amber-200">
          Reversing Route
        </div>
      )}
      {hud.hazardAlert && (
        <div className="mt-1.5 rounded border border-amber-300/50 bg-[#3a2206]/88 px-2.5 py-0.5 font-telemetry text-[9px] font-extrabold uppercase tracking-[0.18em] text-amber-100">
          {hud.hazardAlert}
        </div>
      )}
    </div>
  );
}

export function DrivingHud({ hud, engine }: { hud: SliceHudState; engine?: HybridBridge | null }) {
  return (
    <>
      <StageReadout hud={hud} />
      <PerspectiveGpsMap hud={hud} />
      <AnalogTachCluster hud={hud} engine={engine} />
    </>
  );
}
