import { useEffect, useMemo, useState } from 'react';
import { CornerDownLeft, MapPin } from 'lucide-react';
import type { RouteCatalogEntry } from '../engine/routeCatalog';

interface Props {
  route: RouteCatalogEntry;
  activeOffsetM?: number;
  onDeploySector: (offsetM: number) => void;
  onClose: () => void;
}

const blueprintNodesCache = new Map<string, Array<{ x: number; y: number }>>();

/** Generate clean deterministic 2D blueprint coordinates (max 120 pts), cached once per route id. */
function sampleRouteNodes(route: RouteCatalogEntry): Array<{ x: number; y: number }> {
  const cached = blueprintNodesCache.get(route.id);
  if (cached) return cached;
  const pts: Array<{ x: number; y: number }> = [];
  const count = 48;
  const seed = route.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 17, 13);
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const waveA = Math.sin(t * Math.PI * (route.regionTab === 'japan' ? 5.2 : 3.4) + seed * 0.1) * (route.lanesLabel === '4 Lanes' ? 68 : 130);
    const waveB = Math.cos(t * Math.PI * 1.9 + seed * 0.25) * 42;
    const x = 180 + t * 680 + waveB * 0.35;
    const y = 380 + (t - 0.5) * -190 + waveA;
    pts.push({ x, y });
  }
  blueprintNodesCache.set(route.id, pts);
  return pts;
}

/**
 * Interactive Monochrome Blueprint Tactical Route Map
 * Dark charcoal top-down grid, neon-magenta dashed route spline, white chevron approach path,
 * left vertical sector tabs, and floating sector callout pin.
 */
export function TacticalRouteMap({ route, onDeploySector, onClose }: Props) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const nodes = useMemo(() => sampleRouteNodes(route), [route]);
  const sector = route.sectors[Math.min(selectedIdx, route.sectors.length - 1)];

  const routeLen = Math.max(1, route.endM - route.startM);
  const sectorFrac = route.mapId === 'infinite'
    ? selectedIdx / Math.max(1, route.sectors.length - 1)
    : Math.max(0, Math.min(1, sector.offsetM / routeLen));
  const pinIdx = Math.min(nodes.length - 1, Math.round(sectorFrac * (nodes.length - 1)));
  const pin = nodes[pinIdx];

  const fullPath = nodes.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const approachStart = Math.max(0, pinIdx - 7);
  const approachPath = nodes
    .slice(approachStart, pinIdx + 1)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  // Deterministic architectural blueprint blocks
  const blocks = useMemo(() => {
    const seed = route.id.charCodeAt(0) * 97 + route.id.charCodeAt(3) * 31;
    return Array.from({ length: 42 }).map((_, i) => {
      const a = Math.sin(seed + i * 12.9898) * 43758.5453;
      const r1 = a - Math.floor(a);
      const b = Math.sin(seed + i * 78.233) * 24634.6345;
      const r2 = b - Math.floor(b);
      return {
        x: 60 + r1 * 880,
        y: 60 + r2 * 480,
        w: 24 + (i % 5) * 18,
        h: 18 + (i % 4) * 14,
        rot: ((i % 7) - 3) * 8,
      };
    });
  }, [route.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose(); }
      else if (e.key === 'Enter') { e.preventDefault(); onDeploySector(sector.offsetM); }
      else if (e.key === 'ArrowDown') setSelectedIdx((i) => Math.min(route.sectors.length - 1, i + 1));
      else if (e.key === 'ArrowUp') setSelectedIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onDeploySector, route.sectors.length, sector.offsetM]);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col justify-between overflow-hidden bg-[#0d1014] text-white select-none">
      {/* Blueprint SVG Canvas */}
      <svg viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <pattern id="bpGrid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="1000" height="600" fill="#0d1014" />
        <rect width="1000" height="600" fill="url(#bpGrid)" />

        {/* Architectural building / contour blocks */}
        {blocks.map((bl, idx) => (
          <rect
            key={idx}
            x={bl.x} y={bl.y} width={bl.w} height={bl.h}
            transform={`rotate(${bl.rot} ${bl.x + bl.w / 2} ${bl.y + bl.h / 2})`}
            fill="#171b22"
            stroke="#262c36"
            strokeWidth="1"
          />
        ))}

        {/* Full route spline as glowing neon-magenta dashed line */}
        <path
          d={fullPath}
          fill="none"
          stroke="rgba(255,31,122,0.22)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d={fullPath}
          fill="none"
          stroke="#ff1f7a"
          strokeWidth="3.2"
          strokeDasharray="10 7"
          strokeLinecap="round"
          style={{ filter: 'drop-shadow(0 0 8px rgba(255,31,122,0.9))' }}
        />

        {/* White chevron approach path into selected sector */}
        {approachPath && (
          <path
            d={approachPath}
            fill="none"
            stroke="#ffffff"
            strokeWidth="3.4"
            strokeDasharray="6 6"
            strokeLinecap="round"
            style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.7))' }}
          />
        )}

        {/* Sector dots */}
        {route.sectors.map((sec, i) => {
          const f = route.mapId === 'infinite' ? i / Math.max(1, route.sectors.length - 1) : Math.max(0, Math.min(1, sec.offsetM / routeLen));
          const n = nodes[Math.min(nodes.length - 1, Math.round(f * (nodes.length - 1)))];
          const active = i === selectedIdx;
          return (
            <g key={sec.id} className="cursor-pointer" onClick={() => setSelectedIdx(i)}>
              <circle cx={n.x} cy={n.y} r={active ? 10 : 5.5} fill={active ? '#ffffff' : '#0d1014'} stroke="#ff1f7a" strokeWidth={active ? 3 : 2} />
            </g>
          );
        })}

        {/* Floating Sector Callout Pin anchored directly on spline */}
        <g transform={`translate(${Math.min(720, Math.max(250, pin.x))}, ${Math.max(96, pin.y - 54)})`}>
          <line x1="0" y1="54" x2="0" y2="18" stroke="#ffffff" strokeWidth="1.4" />
          <rect x="-112" y="-22" width="224" height="24" fill="#ffffff" />
          <text x="0" y="-6" textAnchor="middle" fill="#0d1014" fontSize="11" fontWeight="900" letterSpacing="2">
            {sector.label}
          </text>
          <rect x="-112" y="2" width="224" height="34" fill="rgba(13,16,20,0.88)" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
          <text x="0" y="22" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="500">
            {sector.description.slice(0, 40)}
          </text>
        </g>
      </svg>

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between px-8 pt-6">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-[0.34em] text-[#ff1f7a]">Tactical Route Blueprint</div>
          <h1 className="font-display text-2xl font-black uppercase tracking-[0.12em] text-white">{route.title}</h1>
        </div>
        <div className="rounded border border-white/15 bg-black/50 px-3 py-1 font-telemetry text-[10px] font-semibold uppercase tracking-widest text-zinc-300">
          {route.lengthKm != null ? `${route.lengthKm.toFixed(1)} KM` : 'INFINITE'} · {route.lanesLabel}
        </div>
      </div>

      {/* Left Vertical Sector Navigation List */}
      <div className="relative z-10 flex flex-1 items-center px-8">
        <div className="flex w-52 flex-col gap-1.5">
          {route.sectors.map((sec, i) => {
            const active = i === selectedIdx;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedIdx(i)}
                className={`flex items-center justify-between border px-4 py-2.5 text-left text-[11px] font-extrabold uppercase tracking-[0.16em] transition ${
                  active
                    ? 'border-white bg-white text-[#0d1014]'
                    : 'border-white/15 bg-[#0d1014]/78 text-zinc-300 hover:border-white/45 hover:text-white'
                }`}
              >
                <span>{sec.label}</span>
                <MapPin className={`h-3 w-3 ${active ? 'text-[#ff1f7a]' : 'text-zinc-500'}`} />
              </button>
            );
          })}
        </div>
      </div>

      {/* Clean bottom corner prompts */}
      <div className="relative z-10 flex items-center justify-between px-8 pb-6">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 border border-white/25 bg-black/55 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-white hover:border-white"
        >
          <span className="rounded bg-white/15 px-1.5 py-0.5 font-telemetry text-[9px]">ESC</span>
          Back
        </button>

        <button
          type="button"
          onClick={() => onDeploySector(sector.offsetM)}
          className="inline-flex items-center gap-2 bg-[#ff1f7a] px-6 py-2.5 text-[11px] font-black uppercase tracking-[0.2em] text-white shadow-[0_0_24px_rgba(255,31,122,0.55)] hover:brightness-110"
        >
          <CornerDownLeft className="h-3.5 w-3.5" />
          [ENTER] Deploy Here
        </button>
      </div>
    </div>
  );
}
