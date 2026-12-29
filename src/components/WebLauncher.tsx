import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronRight,
  Flag,
  Gamepad2,
  Keyboard,
  Map as MapIcon,
  Play,
  Shield,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { detectActiveGamepad, detectRecommendedInputMode, type GamepadStatus, type InputMode } from '../engine/input/InputTypes';
import { getRoutePreviewSvgPath, ROUTE_CATALOG, type RouteDirection } from '../engine/routeCatalog';
import type { CarStyleConfig, SliceGameMode, SliceMapId, SliceTimeOfDay } from '../engine/sliceTypes';
import { getRosterCar, VEHICLE_ROSTER, type RosterCarId } from '../engine/vehicleRoster';

interface Props {
  inputMode: InputMode;
  gameMode: SliceGameMode;
  mapId: SliceMapId;
  routeId: string;
  routeDirection: RouteDirection;
  worldTour: boolean;
  timeOfDay: SliceTimeOfDay;
  carId: RosterCarId;
  carStyle: CarStyleConfig;
  crashPhysicsEnabled: boolean;
  onSelectInput: (mode: InputMode) => void;
  onSelectMode: (mode: SliceGameMode) => void;
  onToggleCrash: (enabled: boolean) => void;
  onSelectRoute: (routeId: string, dir?: RouteDirection) => void;
  onToggleDirection: (dir: RouteDirection) => void;
  onToggleWorldTour: (enabled: boolean) => void;
  onSelectTod: (tod: SliceTimeOfDay) => void;
  onSelectCar: (id: RosterCarId) => void;
  onStyleChange: (partial: Partial<CarStyleConfig>) => void;
  onOpenTacticalMap: () => void;
  onDrive: () => void;
}

const MODE_CARDS: Array<{ id: SliceGameMode; title: string; rule: string }> = [
  { id: 'checkpointRush', title: 'Milestone Rush', rule: 'Countdown gates & bonus splits' },
  { id: 'freeDrive', title: 'Free Drive', rule: 'Pure open-road cruising' },
  { id: 'timeTrial', title: 'Time Trial', rule: 'Chase Fresnel ghost car' },
  { id: 'roadRace', title: 'Road Race', rule: 'Pack battle vs 5 AI rivals' },
  { id: 'tougeDuel', title: 'Touge 1v1', rule: 'Mountain lead/chase duel' },
];

const REGION_TABS: Array<{ id: 'europe' | 'japan' | 'middleEast' | 'infinite'; label: string }> = [
  { id: 'europe', label: 'Europe' },
  { id: 'japan', label: 'Japan' },
  { id: 'middleEast', label: 'Middle East' },
  { id: 'infinite', label: 'Endless' },
];

const TOD_OPTIONS: Array<{ id: SliceTimeOfDay; label: string }> = [
  { id: 'dusk', label: 'Golden Dusk' },
  { id: 'dawn', label: 'Misty Dawn' },
  { id: 'night', label: 'Midnight' },
  { id: 'noon', label: 'Noon' },
];

const PAINT_SWATCHES = ['#7f1420', '#11141a', '#16467a', '#0e4c42', '#dfd8cb', '#c87314'];
const STEPS = ['Controls', 'Mode & Rules', 'Routes', 'Showroom'];

export function WebLauncher({
  inputMode,
  gameMode,
  routeId,
  routeDirection,
  worldTour,
  timeOfDay,
  carId,
  carStyle,
  crashPhysicsEnabled,
  onSelectInput,
  onSelectMode,
  onToggleCrash,
  onSelectRoute,
  onToggleDirection,
  onToggleWorldTour,
  onSelectTod,
  onSelectCar,
  onStyleChange,
  onOpenTacticalMap,
  onDrive,
}: Props) {
  const [step, setStep] = useState(0);
  const [regionTab, setRegionTab] = useState<'europe' | 'japan' | 'middleEast' | 'infinite'>('europe');
  const [recommended] = useState<InputMode>(() => detectRecommendedInputMode());
  const [padStatus, setPadStatus] = useState<GamepadStatus>(() => detectActiveGamepad());
  const activeCar = getRosterCar(carId);
  const visibleRoutes = ROUTE_CATALOG.filter((r) => r.regionTab === regionTab);

  useEffect(() => {
    const sync = () => setPadStatus(detectActiveGamepad());
    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    const id = window.setInterval(sync, 700);
    return () => {
      window.removeEventListener('gamepadconnected', sync);
      window.removeEventListener('gamepaddisconnected', sync);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      onDrive();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDrive]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-b from-black/72 via-black/26 to-black/82 p-5 sm:p-7">
      {/* Sleek thin dark top header bar */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0f16]/76 px-4 py-2 backdrop-blur-xl">
        <div className="flex items-center gap-4">
          <div>
            <div className="text-[8px] font-bold uppercase tracking-[0.34em] text-amber-300/90">Strada Horizon</div>
            <h1 className="font-display text-base font-black uppercase tracking-[0.18em] text-white">Apex Edition</h1>
          </div>
          <div className="hidden h-6 w-[1px] bg-white/12 sm:block" />
          <div className="hidden items-center gap-2 text-[10px] sm:flex">
            <span className="font-display font-bold text-white">{activeCar.name}</span>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-telemetry text-[9px] text-amber-200">{activeCar.powerHp} HP</span>
            <span className="rounded border border-sky-300/35 bg-sky-400/12 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-200">
              {inputMode}
            </span>
          </div>
        </div>

        <nav className="flex items-center gap-1 rounded-full border border-white/12 bg-black/50 p-1">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={`rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-wider transition ${
                step === idx ? 'bg-amber-300 text-[#191206]' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {idx + 1}. {label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={onDrive}
          className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-4 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[#181106] hover:bg-amber-200"
        >
          <Play className="h-3 w-3 fill-current" />
          Drive
        </button>
      </header>

      {/* Main Step Viewport */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-6xl flex-1 items-center justify-center py-4">
        {step === 0 && (
          <div className="w-full max-w-4xl space-y-4">
            <h2 className="text-center font-display text-2xl font-bold tracking-[0.14em] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]">
              How do you want to play?
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {([
                { id: 'keyboard' as const, title: 'Keyboard', sub: 'WASD / Arrows · Heavy hydraulic steering · Space Drift', Icon: Keyboard },
                { id: 'touch' as const, title: 'Touch', sub: 'Mobile Slider / Wheel / Gyro · Slide-to-Brake', Icon: Smartphone },
                { id: 'gamepad' as const, title: 'Joystick / Pad', sub: padStatus.connected ? `Connected: ${padStatus.name}` : 'Connect controller & press any button', Icon: Gamepad2 },
              ]).map(({ id, title, sub, Icon }) => {
                const active = inputMode === id;
                const rec = recommended === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { onSelectInput(id); setStep(1); }}
                    className={`rounded-2xl border p-5 text-left backdrop-blur-xl transition ${
                      active ? 'border-amber-300 bg-[#121824]/88 shadow-[0_0_28px_rgba(251,191,36,0.2)]' : 'border-white/15 bg-black/55 hover:border-white/40'
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <Icon className={`h-6 w-6 ${active ? 'text-amber-300' : 'text-zinc-300'}`} />
                      {rec && <span className="rounded-full bg-amber-300/20 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-200">Recommended</span>}
                    </div>
                    <div className="font-display text-lg font-bold text-white">{title}</div>
                    <div className="mt-1 text-[11px] text-zinc-300">{sub}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="w-full max-w-5xl space-y-4">
            <h2 className="text-center font-display text-2xl font-bold tracking-[0.14em] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]">
              What do you want to play?
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {MODE_CARDS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMode(m.id)}
                  className={`rounded-2xl border p-3.5 text-left backdrop-blur-xl transition ${
                    gameMode === m.id ? 'border-amber-300 bg-[#121824]/88 text-white' : 'border-white/15 bg-black/55 text-zinc-200 hover:border-white/35'
                  }`}
                >
                  <Flag className={`mb-2 h-4 w-4 ${gameMode === m.id ? 'text-amber-300' : 'text-zinc-400'}`} />
                  <div className="font-display text-sm font-bold leading-tight">{m.title}</div>
                  <div className="mt-1 text-[10px] text-zinc-400">{m.rule}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-col items-center justify-center gap-2 pt-2 sm:flex-row">
              <button
                type="button"
                onClick={() => onToggleCrash(true)}
                className={`flex min-w-[240px] items-center justify-center gap-2.5 rounded-xl border px-5 py-3 text-xs font-bold uppercase tracking-wider backdrop-blur-xl transition ${
                  crashPhysicsEnabled ? 'border-rose-300/70 bg-rose-500/24 text-rose-100' : 'border-white/15 bg-black/48 text-zinc-300'
                }`}
              >
                <ShieldAlert className="h-4 w-4" />
                Crash Physics: ON · Impacts
              </button>
              <button
                type="button"
                onClick={() => onToggleCrash(false)}
                className={`flex min-w-[240px] items-center justify-center gap-2.5 rounded-xl border px-5 py-3 text-xs font-bold uppercase tracking-wider backdrop-blur-xl transition ${
                  !crashPhysicsEnabled ? 'border-emerald-300/70 bg-emerald-500/24 text-emerald-100' : 'border-white/15 bg-black/48 text-zinc-300'
                }`}
              >
                <Shield className="h-4 w-4" />
                Crash Physics: OFF · Chill
              </button>
            </div>
          </div>
        )}

        {/* Step 3: 3-Column Vertical Split Route Entry Grid */}
        {step === 2 && (
          <div className="flex w-full flex-col gap-3">
            {/* Region Filter Tabs + Direction Toggle + Time of Day */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-xl border border-white/12 bg-black/60 p-1 backdrop-blur-xl">
                {REGION_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRegionTab(t.id)}
                    className={`rounded-lg px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] transition ${
                      regionTab === t.id ? 'bg-white text-[#0d1014]' : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleDirection(routeDirection === 'forward' ? 'reverse' : 'forward')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-xl ${
                    routeDirection === 'reverse'
                      ? 'border-[#ff1f7a]/70 bg-[#ff1f7a]/20 text-pink-100'
                      : 'border-white/18 bg-black/55 text-zinc-200'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  {routeDirection === 'forward' ? 'Forward (Downhill)' : 'Reverse (Uphill)'}
                </button>

                <div className="flex gap-1">
                  {TOD_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTod(t.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[9px] font-bold uppercase backdrop-blur-xl ${
                        timeOfDay === t.id ? 'border-amber-300 bg-amber-300/20 text-amber-100' : 'border-white/12 bg-black/50 text-zinc-400'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {regionTab === 'infinite' && (
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => onToggleWorldTour(!worldTour)}
                  className={`rounded-full border px-4 py-1 text-[10px] font-bold uppercase tracking-wider ${
                    worldTour ? 'border-emerald-300/70 bg-emerald-500/20 text-emerald-100' : 'border-white/20 bg-black/50 text-zinc-300'
                  }`}
                >
                  World Tour Biome Cycling (Every 12 km): {worldTour ? 'ON' : 'OFF'}
                </button>
              </div>
            )}

            {/* 3 Full-Height Vertical Split Cards */}
            <div className={`grid w-full gap-3 ${visibleRoutes.length === 1 ? 'grid-cols-1 max-w-md mx-auto' : 'grid-cols-1 sm:grid-cols-3'}`}>
              {visibleRoutes.map((r) => {
                const selected = routeId === r.id;
                return (
                  <div
                    key={r.id}
                    onClick={() => onSelectRoute(r.id, routeDirection)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelectRoute(r.id, routeDirection); }}
                    className={`group flex min-h-[340px] cursor-pointer flex-col overflow-hidden rounded-2xl border transition ${
                      selected
                        ? 'border-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.22)]'
                        : 'border-white/15 hover:border-white/40'
                    }`}
                  >
                    {/* Top half: rich themed scenic backdrop + real computed 2D route silhouette */}
                    <div className={`relative flex flex-1 flex-col justify-between overflow-hidden bg-gradient-to-br ${r.backdropClass} p-5`}>
                      {/* Stylized scenic horizon silhouettes tailored per biome */}
                      <svg viewBox="0 0 240 160" preserveAspectRatio="xMidYMax slice" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full opacity-35">
                        {r.regionTab === 'europe' && (
                          <path d="M0,160 L0,96 L46,48 L92,90 L144,34 L196,86 L240,54 L240,160 Z" fill="#0d131c" />
                        )}
                        {r.regionTab === 'japan' && (
                          <>
                            <path d="M0,160 L0,105 L68,62 L138,94 L208,58 L240,84 L240,160 Z" fill="#180e1c" />
                            <rect x="170" y="72" width="44" height="5" fill="#e11d48" />
                            <rect x="176" y="77" width="4" height="44" fill="#e11d48" />
                            <rect x="204" y="77" width="4" height="44" fill="#e11d48" />
                            <circle cx="52" cy="84" r="18" fill="#f7b2c4" opacity="0.45" />
                            <circle cx="72" cy="96" r="14" fill="#f28ca8" opacity="0.35" />
                          </>
                        )}
                        {r.regionTab === 'middleEast' && (
                          <>
                            <path d="M0,160 L0,110 L40,78 L96,78 L112,102 L166,68 L220,98 L240,92 L240,160 Z" fill="#1a0f0a" />
                            <rect x="52" y="96" width="2" height="32" fill="#f59e0b" opacity="0.7" />
                            <circle cx="53" cy="96" r="5" fill="#fde68a" opacity="0.55" />
                            <rect x="184" y="88" width="2" height="40" fill="#f59e0b" opacity="0.7" />
                            <circle cx="185" cy="88" r="5" fill="#fde68a" opacity="0.55" />
                          </>
                        )}
                        {r.regionTab === 'infinite' && (
                          <path d="M0,160 L0,118 Q60,72 120,104 T240,92 L240,160 Z" fill="#0d1118" />
                        )}
                      </svg>

                      <div className="relative z-10 flex items-center justify-between">
                        <span className="rounded bg-[#0a0e14]/72 px-2 py-0.5 text-[8px] font-black uppercase tracking-[0.22em] text-white">
                          Route Open
                        </span>
                        {selected && (
                          <span className="rounded bg-amber-300 px-2 py-0.5 text-[8px] font-black uppercase tracking-widest text-[#181106]">
                            Selected
                          </span>
                        )}
                      </div>

                      <div className="relative z-10 my-2 flex items-center justify-center">
                        {(() => {
                          const realPath = getRoutePreviewSvgPath(r);
                          return (
                            <svg viewBox="0 0 120 120" className="h-28 w-28 overflow-visible">
                              <path d={realPath} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
                              <path d={realPath} fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          );
                        })()}
                      </div>

                      <div className="relative z-10">
                        <div className="font-display text-3xl font-black uppercase leading-none tracking-[0.06em] text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.65)]">
                          {r.shortTitle}
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-white/80">{r.subtitle}</div>
                      </div>
                    </div>

                    {/* Bottom dark half: structured two-row telemetry footer */}
                    <div className="border-t border-white/10 bg-[#0b0f16]/94 px-4 py-3 text-[10px]">
                      <div className="grid grid-cols-2 gap-2 border-b border-white/10 pb-2">
                        <div>
                          <div className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Distance</div>
                          <div className="font-telemetry text-xs font-bold text-white">
                            {r.lengthKm != null ? `${r.lengthKm.toFixed(1)} km` : 'Endless'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Lanes</div>
                          <div className="font-telemetry text-xs font-bold text-amber-200">{r.lanesLabel}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Dir</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectRoute(r.id, routeDirection === 'forward' ? 'reverse' : 'forward');
                            }}
                            className="rounded border border-white/18 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white hover:border-amber-300"
                          >
                            {routeDirection === 'forward' ? 'FWD' : 'REV'}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRoute(r.id, routeDirection);
                            onOpenTacticalMap();
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#ff1f7a]/55 bg-[#ff1f7a]/15 px-2 py-0.5 text-[9px] font-bold uppercase text-pink-200 hover:bg-[#ff1f7a]/30"
                        >
                          <MapIcon className="h-3 w-3" />
                          Route Map
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer: Nav OR Showroom Strip */}
      <footer className="pointer-events-auto">
        {step < 3 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="rounded-full border border-white/18 bg-black/52 px-5 py-2.5 text-[10px] font-bold uppercase tracking-widest text-zinc-200 backdrop-blur-md disabled:opacity-35"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(3, s + 1))}
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-6 py-2.5 text-[11px] font-black uppercase tracking-widest text-[#11151d] hover:bg-amber-200"
            >
              Next: {STEPS[step + 1]}
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-black/62 p-3 backdrop-blur-xl">
              <div className="flex items-center gap-2">
                {PAINT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onStyleChange({ paintColor: hex })}
                    className={`h-6 w-6 rounded-full border ${carStyle.paintColor === hex ? 'scale-110 border-white' : 'border-white/25'}`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  value={carStyle.plateText}
                  maxLength={10}
                  onChange={(e) => onStyleChange({ plateText: e.target.value })}
                  className="ml-2 w-28 rounded-lg border border-white/18 bg-black/55 px-2.5 py-1 font-telemetry text-[10px] font-bold uppercase text-white outline-none focus:border-amber-300"
                  placeholder="HZ 001 APX"
                />
              </div>

              <button
                type="button"
                onClick={onDrive}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-8 py-2.5 font-display text-sm font-black uppercase tracking-[0.2em] text-[#181106] shadow-[0_0_24px_rgba(251,191,36,0.45)] hover:bg-amber-200"
              >
                <Play className="h-4 w-4 fill-current" />
                Drive
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              {VEHICLE_ROSTER.map((c) => {
                const active = carId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCar(c.id)}
                    className={`rounded-xl border px-3 py-2 text-left backdrop-blur-xl transition ${
                      active ? 'border-amber-300 bg-amber-300/20 text-white' : 'border-white/14 bg-black/55 text-zinc-300 hover:border-white/35'
                    }`}
                  >
                    <div className="truncate font-display text-[11px] font-bold">{c.name}</div>
                    <div className="flex items-center justify-between text-[9px] text-zinc-400">
                      <span>{c.drivetrain} · {c.powerHp} HP</span>
                      <span className="rounded bg-white/10 px-1 py-0.5 text-[7px] font-bold uppercase text-amber-200">
                        {c.isAeroVariant ? `Shell #${c.ogModelSlot + 1} · GT Aero` : `Shell #${c.ogModelSlot + 1}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
