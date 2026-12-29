import { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Film,
  Flag,
  Map as MapIcon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { DrivingHud } from './components/DrivingHud';
import { PhotoModeOverlay } from './components/PhotoModeOverlay';
import { ReplayOverlay } from './components/ReplayOverlay';
import { RotateOverlay } from './components/RotateOverlay';
import { SpeedOverlay } from './components/SpeedOverlay';
import { TacticalRouteMap } from './components/TacticalRouteMap';
import { TouchHudOverlay } from './components/TouchHudOverlay';
import { WebLauncher } from './components/WebLauncher';
import { RADIO_STATIONS } from './engine/audio/AudioTypes';
import { HybridBridge, PASSO_AURELIA_REGIONS } from './engine/HybridBridge';
import { getRouteById } from './engine/routeCatalog';
import {
  DEFAULT_TOUCH_CONFIG,
  loadSavedInputMode,
  type InputMode,
} from './engine/input/InputTypes';
import {
  DEFAULT_CAR_STYLE,
  SLICE_PRESETS,
  type CarStyleConfig,
  type HandlingPresetId,
  type SliceGraphicsPreset,
  type SliceHudState,
} from './engine/sliceTypes';
import {
  exitAndroidApp,
  hideAndroidStatusBar,
  lockLandscapeOrientation,
  registerPlatformLifecycle,
} from './platform/androidBridge';

const HUD_UPDATE_INTERVAL_MS = 100; // Strict 10 Hz React HUD throttle
const PRESET_LIST: SliceGraphicsPreset[] = ['potato', 'performance', 'high', 'ultra', 'apex'];
const HANDLING_PRESETS: Array<{ id: HandlingPresetId; label: string }> = [
  { id: 'touring', label: 'Touring' },
  { id: 'sport', label: 'Sport' },
  { id: 'proSim', label: 'Pro Sim' },
  { id: 'tougeDrift', label: 'Drift' },
];

function clamp(v: number, lo: number, hi: number): number { return Math.min(hi, Math.max(lo, v)); }
function finite(v: number, fallback = 0): number { return Number.isFinite(v) ? v : fallback; }
function formatClock(seconds: number): string {
  const s = Math.max(0, finite(seconds));
  const w = Math.floor(s);
  return `${String(Math.floor(w / 60)).padStart(2, '0')}:${String(w % 60).padStart(2, '0')}.${String(Math.floor((s - w) * 100)).padStart(2, '0')}`;
}

function SplineMinimap({ hud }: { hud: SliceHudState }) {
  const points = hud.minimap;
  if (points.length < 2) return null;
  const reactId = useId().replace(/:/g, '');
  const clipId = `hz-map-${reactId}`;
  const cos = Math.cos(finite(hud.heading));
  const sin = Math.sin(finite(hud.heading));
  const toMap = (wx: number, wz: number): [number, number] => {
    const dx = finite(wx) - finite(hud.playerX);
    const dz = finite(wz) - finite(hud.playerZ);
    return [56 + (dx * cos - dz * sin) * 0.28, 56 + (dx * sin + dz * cos) * 0.28];
  };
  return (
    <svg viewBox="0 0 112 112" className="h-[80px] w-[80px] shrink-0 drop-shadow-[0_6px_22px_rgba(0,0,0,0.45)] sm:h-[96px] sm:w-[96px]" role="img" aria-label="Route minimap">
      <defs><clipPath id={clipId}><circle cx="56" cy="56" r="50" /></clipPath></defs>
      <circle cx="56" cy="56" r="52" fill="rgba(10,14,20,0.42)" stroke="rgba(255,244,224,0.22)" strokeWidth="1.2" />
      <g clipPath={`url(#${clipId})`}>
        {points.map((pt, i) => {
          if (i === points.length - 1) return null;
          const next = points[i + 1];
          const [x1, y1] = toMap(pt.x, pt.z);
          const [x2, y2] = toMap(next.x, next.z);
          const sev = clamp(finite(pt.severity), 0, 1);
          const color = sev > 0.65 ? '#f87171' : sev > 0.3 ? '#fbbf24' : '#f5f0e6';
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={clamp(finite(pt.width, 6) * 0.38, 2.2, 6)} strokeLinecap="round" opacity="0.9" />;
        })}
      </g>
      <path d="M56 46.5 L50.5 63 L56 59.5 L61.5 63 Z" fill="#fbbf24" stroke="#0c1015" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

function FloatingCluster({ speed, rpm, redline, gearLabel, compact }: { speed: number; rpm: number; redline: number; gearLabel: string; compact?: boolean }) {
  const frac = clamp(rpm / Math.max(1, redline), 0, 1);
  const cx = 112, cy = 96, r = 74;
  const arcPath = (f: number) => {
    const c = clamp(f, 0.005, 1);
    const a0 = (148 * Math.PI) / 180;
    const a1 = ((148 + 212 * c) * Math.PI) / 180;
    return `M ${(cx + Math.cos(a0) * r).toFixed(1)} ${(cy + Math.sin(a0) * r).toFixed(1)} A ${r} ${r} 0 ${212 * c > 180 ? 1 : 0} 1 ${(cx + Math.cos(a1) * r).toFixed(1)} ${(cy + Math.sin(a1) * r).toFixed(1)}`;
  };
  const hot = frac > 0.9;
  const color = hot ? '#f87171' : frac > 0.72 ? '#fbbf24' : '#f5ede0';

  if (compact) {
    return (
      <div className="flex items-center gap-2 rounded-full border border-white/18 bg-black/48 px-3.5 py-1.5 font-telemetry backdrop-blur-md">
        <span className="text-lg font-bold leading-none text-white tabular-nums">{Math.round(speed)}</span>
        <span className="text-[9px] font-semibold uppercase text-zinc-400">km/h</span>
        <span className={`flex h-6 w-6 items-center justify-center rounded-md border text-xs font-bold ${hot ? 'border-rose-300/70 bg-rose-500/30 text-rose-100' : 'border-amber-200/45 bg-black/40 text-amber-100'}`}>{gearLabel}</span>
      </div>
    );
  }

  return (
    <div className="relative h-[132px] w-[198px] select-none drop-shadow-[0_6px_26px_rgba(0,0,0,0.65)] sm:h-[148px] sm:w-[222px]" aria-label="Speed and tachometer">
      <svg viewBox="0 0 212 146" className="h-full w-full overflow-visible">
        <path d={arcPath(1)} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="6" strokeLinecap="round" />
        <path d={arcPath(frac)} fill="none" stroke={color} strokeWidth="6.5" strokeLinecap="round" style={{ filter: hot ? 'drop-shadow(0 0 8px rgba(248,113,113,0.8))' : 'drop-shadow(0 0 5px rgba(251,191,36,0.35))' }} />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end pb-[22px] pl-1 sm:pb-[26px]">
        <div className="flex items-end gap-2">
          <span className="font-telemetry text-[42px] font-bold leading-none tracking-[-0.06em] text-[#fffaf0] tabular-nums sm:text-[48px]">{Math.round(speed)}</span>
          <span className={`mb-1 flex h-8 w-8 items-center justify-center rounded-lg border font-telemetry text-base font-bold leading-none tabular-nums ${hot ? 'border-rose-300/70 bg-rose-500/30 text-rose-100' : 'border-amber-200/45 bg-black/35 text-amber-100'}`}>{gearLabel}</span>
        </div>
        <div className="mt-1 flex items-center gap-2 font-telemetry text-[9px] font-semibold uppercase tracking-[0.22em] text-white/70">
          <span>KM/H</span><span className="text-white/30">·</span><span className="tabular-nums">{(rpm / 1000).toFixed(1)}k</span>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HybridBridge | null>(null);

  const [hud, setHud] = useState<SliceHudState | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>(() => loadSavedInputMode() ?? 'keyboard');
  const [launcherOpen, setLauncherOpen] = useState(true);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [tacticalMapOpen, setTacticalMapOpen] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [showExitPrompt, setShowExitPrompt] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);

  const stateRef = useRef({ launcherOpen, pauseOpen, photoActive: false, replayActive: false });
  stateRef.current.launcherOpen = launcherOpen;
  stateRef.current.pauseOpen = pauseOpen;
  stateRef.current.photoActive = Boolean(hud?.photoMode?.active);
  stateRef.current.replayActive = Boolean(hud?.replay?.active);

  useEffect(() => {
    const checkOrient = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches;
      setIsPortraitMobile(Boolean((coarse || inputMode === 'touch') && window.innerHeight > window.innerWidth && window.innerWidth < 768));
    };
    checkOrient();
    window.addEventListener('resize', checkOrient);
    window.addEventListener('orientationchange', checkOrient);
    return () => {
      window.removeEventListener('resize', checkOrient);
      window.removeEventListener('orientationchange', checkOrient);
    };
  }, [inputMode]);

  useEffect(() => { engineRef.current?.setLifecyclePaused(isPortraitMobile); }, [isPortraitMobile]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;
    let disposed = false, hasPublishedHud = false, lastHudUpdate = 0;

    try {
      const engine = new HybridBridge(
        mount,
        (snapshot) => {
          if (disposed) return;
          if (snapshot.toggleDebugRequested) setShowDebug((v) => !v);
          if (snapshot.pauseRequested && !stateRef.current.launcherOpen) setPauseOpen((v) => !v);
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (hasPublishedHud && now - lastHudUpdate < HUD_UPDATE_INTERVAL_MS && !snapshot.contextLost) return;
          hasPublishedHud = true;
          lastHudUpdate = now;
          setHud({ ...snapshot, minimap: snapshot.minimap });
        },
        (message) => {
          if (!disposed) setEngineError(message);
        },
      );
      if (disposed) engine.dispose();
      else engineRef.current = engine;
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : 'Unable to start WebGL2');
    }

    const unreg = registerPlatformLifecycle({
      onPause: () => engineRef.current?.setLifecyclePaused(true),
      onResume: () => { if (!stateRef.current.launcherOpen) engineRef.current?.setLifecyclePaused(false); },
      onBackButton: () => {
        if (stateRef.current.photoActive) engineRef.current?.togglePhotoMode(false);
        else if (stateRef.current.replayActive) engineRef.current?.toggleReplay(false);
        else if (stateRef.current.pauseOpen) setPauseOpen(false);
        else if (stateRef.current.launcherOpen) setShowExitPrompt(true);
        else setPauseOpen(true);
      },
    });

    return () => {
      disposed = true;
      unreg();
      const engine = engineRef.current;
      engineRef.current = null;
      engine?.dispose();
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setTimerPaused(pauseOpen || tacticalMapOpen);
    engineRef.current?.setGarageShowcase(launcherOpen);
  }, [pauseOpen, tacticalMapOpen, launcherOpen]);

  // Tab opens Monochrome Blueprint Tactical Route Map directly while driving
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || launcherOpen || tacticalMapOpen) return;
      e.preventDefault();
      setTacticalMapOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [launcherOpen, tacticalMapOpen]);

  const handleDrive = () => {
    setLauncherOpen(false);
    setPauseOpen(false);
    // Restart the stage so the car is not frozen at the finish line / with the
    // summary overlay active.  restartStage() is safe to call even if the prior
    // run had not yet finished – it just resets position and state.
    engineRef.current?.restartStage();
    engineRef.current?.setInputMode(inputMode, true);
    if (inputMode === 'touch') {
      void hideAndroidStatusBar();
      void lockLandscapeOrientation();
    }
  };

  const rpm = hud ? Math.max(0, finite(hud.rpm)) : 0;
  const redline = hud ? Math.max(1, finite(hud.redlineRpm, 1)) : 1;
  const gearLabel = !hud ? '1' : hud.gear === -1 ? 'R' : String(hud.gear);
  const speed = hud ? Math.max(0, finite(hud.speedKmh)) : 0;
  const distance = hud ? Math.max(0, finite(hud.distanceKm)) : 0;
  const activeStation = RADIO_STATIONS.find((s) => s.id === hud?.audio.station) ?? RADIO_STATIONS[0];
  const carStyle: CarStyleConfig = hud?.carStyle ?? DEFAULT_CAR_STYLE;
  const touchConfig = hud?.touchConfig ?? DEFAULT_TOUCH_CONFIG;
  const crashOn = hud?.crashPhysicsEnabled ?? true;
  const photoActive = Boolean(hud?.photoMode?.active);
  const replayActive = Boolean(hud?.replay?.active);
  const showDrivingHud = Boolean(hud && !launcherOpen && !photoActive && !replayActive);
  const showTouchHud = Boolean(showDrivingHud && inputMode === 'touch' && !pauseOpen && !isPortraitMobile);
  const showSummary = Boolean(hud && !launcherOpen && (hud.finished || hud.checkpoint.finished || hud.checkpoint.failed));
  const distToCpKm = hud ? Math.max(0, finite(hud.checkpoint.nextCheckpointDistM) / 1000) : 0;

  return (
    <main className="touch-surface relative h-full min-h-[100svh] w-full select-none overflow-hidden bg-[#090d12] text-white">
      <div
        ref={mountRef}
        className="touch-surface fixed inset-0 z-0 h-full w-full bg-[#090d12]"
        style={photoActive && hud?.photoMode?.rollDeg ? {
          transform: `rotate(${hud.photoMode.rollDeg}deg) scale(1.06)`,
        } : undefined}
        aria-label="Strada Horizon 3D driving view"
      />

      {showDrivingHud && hud && <SpeedOverlay speedKmh={speed} impactFlash={hud.impactFlash ?? 0} />}
      {isPortraitMobile && <RotateOverlay />}

      {launcherOpen && !isPortraitMobile && hud && (
        <WebLauncher
          inputMode={inputMode}
          gameMode={hud.gameMode}
          mapId={hud.mapId}
          routeId={hud.routeId ?? 'eu-full'}
          routeDirection={hud.routeDirection ?? 'forward'}
          worldTour={hud.worldTour}
          timeOfDay={hud.timeOfDay}
          carId={hud.carId ?? 'valdosta'}
          carStyle={carStyle}
          crashPhysicsEnabled={crashOn}
          onSelectInput={(m) => { setInputMode(m); engineRef.current?.setInputMode(m, false); }}
          onSelectMode={(m) => engineRef.current?.setGameMode(m)}
          onToggleCrash={(en) => engineRef.current?.setCrashPhysics(en)}
          onSelectRoute={(rid, dir) => engineRef.current?.setRoute(rid, dir)}
          onToggleDirection={(dir) => engineRef.current?.setRouteDirection(dir)}
          onToggleWorldTour={(en) => engineRef.current?.setWorldTour(en)}
          onSelectTod={(tod) => engineRef.current?.setTimeOfDay(tod)}
          onSelectCar={(id) => { void engineRef.current?.setCarId(id); }}
          onStyleChange={(partial) => engineRef.current?.setCarStyle(partial)}
          onOpenTacticalMap={() => setTacticalMapOpen(true)}
          onDrive={handleDrive}
        />
      )}

      {tacticalMapOpen && hud && (
        <TacticalRouteMap
          route={getRouteById(hud.routeId ?? 'eu-full')}
          onDeploySector={(offsetM) => {
            engineRef.current?.jumpToRouteOffset(offsetM);
            setTacticalMapOpen(false);
            setPauseOpen(false);
            setLauncherOpen(false);
            engineRef.current?.setInputMode(inputMode, true);
          }}
          onClose={() => setTacticalMapOpen(false)}
        />
      )}

      {hud?.contextLost && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/88 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-amber-300/35 bg-[#111820] p-6">
            <Activity className="mx-auto mb-3 h-7 w-7 animate-pulse text-amber-300" />
            <h2 className="font-display text-base font-bold text-white">GPU Context Reset — Switching to Low Preset & Reloading</h2>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-amber-300 px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1a1309]"
            >
              Reload Now
            </button>
          </div>
        </div>
      )}

      {showTouchHud && engineRef.current && (
        <TouchHudOverlay
          controller={engineRef.current.input.touch}
          config={touchConfig}
          manualTransmission={Boolean(hud?.manualTransmission)}
          onPause={() => setPauseOpen(true)}
          onReset={() => engineRef.current?.resetCar()}
          onCamera={() => engineRef.current?.cycleCamera()}
        />
      )}

      {photoActive && hud?.photoMode && (
        <PhotoModeOverlay
          state={hud.photoMode}
          onChange={(p) => engineRef.current?.updatePhotoMode(p)}
          onOrbit={(az, pi, rad) => engineRef.current?.adjustPhotoOrbit(az, pi, rad)}
          onExport={() => engineRef.current?.exportPhotoPng()}
          onExit={() => engineRef.current?.togglePhotoMode(false)}
        />
      )}

      {replayActive && hud?.replay && (
        <ReplayOverlay state={hud.replay} onChange={(p) => engineRef.current?.updateReplay(p)} onExit={() => engineRef.current?.toggleReplay(false)} />
      )}

      {showDrivingHud && hud && !tacticalMapOpen && (
        <>
          <DrivingHud hud={hud} engine={engineRef.current} />
          <div className="safe-hud-inset pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col items-start gap-2">
                {showDebug && (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-white/15 bg-[#0a0e14]/82 px-3 py-1 font-telemetry text-[10px] text-zinc-200">
                    <span>{Math.round(finite(hud.fps))} FPS</span><span className="text-white/25">|</span>
                    <span>{finite(hud.frameTimeMs).toFixed(1)} ms</span><span className="text-white/25">|</span>
                    <span className="text-amber-200">{Math.round(finite(hud.activeChunks))} CHK</span><span className="text-white/25">|</span>
                    <span className={hud.drawCalls >= 80 ? 'text-rose-300' : 'text-emerald-200'}>{Math.round(finite(hud.drawCalls))} CALLS</span><span className="text-white/25">|</span>
                    <span>{(finite(hud.triangles) / 1000).toFixed(1)}k TRIS</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col items-center gap-1.5">
                {hud.wrecked && (
                  <div className="rounded-full border border-rose-300/70 bg-[#4c121e]/88 px-4 py-1 font-telemetry text-xs font-extrabold uppercase tracking-widest text-white">
                    Heavy Impact · Press R to Recover
                  </div>
                )}
                {hud.checkpoint.splitBannerTimer > 0 && hud.checkpoint.splitDeltaS !== null && (
                  <div className={`rounded-full border px-3 py-0.5 font-telemetry text-[11px] font-bold ${hud.checkpoint.splitDeltaS <= 0 ? 'border-emerald-300/45 bg-[#0c3123]/88 text-emerald-100' : 'border-rose-300/45 bg-[#3b121c]/88 text-rose-100'}`}>
                    {hud.checkpoint.splitDeltaS <= 0 ? '' : '+'}{hud.checkpoint.splitDeltaS.toFixed(2)}s · +{hud.checkpoint.bonusEarnedS.toFixed(0)}s ({hud.checkpoint.medal})
                  </div>
                )}
                {hud.radioToast && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/30 bg-[#0a0e14]/82 px-3 py-0.5 text-[10px] font-semibold tracking-wider text-amber-100">
                    <Radio className="h-3 w-3 text-amber-300" />{hud.radioToast}
                  </div>
                )}
                {hud.combo?.active && hud.combo.score > 0 && (
                  <div className="flex items-center gap-2 rounded-full border border-amber-300/50 bg-[#362205]/86 px-3.5 py-0.5 font-telemetry text-[11px] font-bold uppercase tracking-wider text-amber-100">
                    <span>{hud.combo.label === 'DRIFT' && (hud.driftAngleDeg ?? 0) >= 12 ? `${hud.driftAngleDeg}° DRIFT` : hud.combo.label}</span>
                    <span className="text-amber-300 tabular-nums">+{hud.combo.score.toLocaleString()}</span>
                    <span className="rounded bg-amber-300/25 px-1.5 text-[9px]">×{hud.combo.multiplier.toFixed(1)}</span>
                  </div>
                )}
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button type="button" onClick={() => setTacticalMapOpen(true)} title="Route Map [Tab]" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0a0e14]/78 text-pink-200 hover:border-[#ff1f7a]">
                  <MapIcon className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => engineRef.current?.cycleRadioStation()} title={`Radio: ${activeStation.name} [M]`} className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0a0e14]/78 text-zinc-100 hover:border-amber-200/50">
                  <Radio className={`h-3.5 w-3.5 ${activeStation.id === 'off' ? 'text-zinc-400' : 'text-amber-300'}`} />
                </button>
                <button type="button" onClick={() => setPauseOpen((v) => !v)} title="Pause [Esc]" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#0a0e14]/78 text-amber-300 hover:border-amber-200/50">
                  <Pause className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Minimal Clean Pause Menu with Instant 6-Region Teleport */}
      {pauseOpen && hud && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/58 p-5 backdrop-blur-md">
          <div className="w-full max-w-md space-y-3.5 rounded-3xl border border-white/15 bg-[#0c121a]/94 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[9px] font-bold uppercase tracking-[0.35em] text-amber-300/80">{hud.sectionName}</div>
                <h2 className="font-display text-2xl font-bold text-white">STRADA HORIZON</h2>
              </div>
              <button type="button" onClick={() => setPauseOpen(false)} className="inline-flex items-center gap-2 rounded-full bg-amber-300 px-5 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#1a1308]">
                <Play className="h-3.5 w-3.5 fill-current" />Resume
              </button>
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.setCrashPhysics(!crashOn)}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider ${crashOn ? 'border-rose-300/50 bg-rose-500/18 text-rose-100' : 'border-emerald-300/50 bg-emerald-500/18 text-emerald-100'}`}
            >
              <span className="flex items-center gap-2">{crashOn ? <ShieldAlert className="h-4 w-4" /> : <Shield className="h-4 w-4" />}Crash Physics</span>
              <span>{crashOn ? 'ON · Impacts' : 'OFF · Chill'}</span>
            </button>

            <div>
              <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-zinc-400">Map / Biome</div>
              <div className="grid grid-cols-4 gap-1.5">
                {([
                  { id: 'europe' as const, label: 'Europe' },
                  { id: 'japan' as const, label: 'Japan' },
                  { id: 'middleEast' as const, label: 'Desert' },
                  { id: 'infinite' as const, label: 'Infinite' },
                ]).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { engineRef.current?.setMap(m.id); setPauseOpen(false); }}
                    className={`rounded-lg border py-1.5 text-[10px] font-semibold ${hud.mapId === m.id ? 'border-amber-300 bg-amber-300/20 text-amber-100' : 'border-white/12 text-zinc-300 hover:border-white/30'}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-zinc-400">Jump to Region</div>
              <div className="grid grid-cols-3 gap-1.5">
                {PASSO_AURELIA_REGIONS.map((reg) => (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => { engineRef.current?.jumpToRegion(reg.id); setPauseOpen(false); }}
                    className={`rounded-lg border px-2 py-1.5 text-[9px] font-semibold ${hud.sectionName === reg.name ? 'border-amber-300 bg-amber-300/20 text-amber-100' : 'border-white/12 text-zinc-300 hover:border-white/30'}`}
                  >
                    {hud.mapId === 'europe' ? reg.name : `${Math.round(reg.startM / 1000)} km`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { engineRef.current?.resetCar(); setPauseOpen(false); }} className="rounded-xl border border-white/15 bg-white/[0.05] py-2 text-[11px] font-semibold">Recover [R]</button>
              <button type="button" onClick={() => { setPauseOpen(false); setTacticalMapOpen(true); }} className="flex items-center justify-center gap-1.5 rounded-xl border border-[#ff1f7a]/45 bg-[#ff1f7a]/15 py-2 text-[11px] font-semibold text-pink-100"><MapIcon className="h-3.5 w-3.5" />Route Map [Tab]</button>
              <button type="button" onClick={() => { setPauseOpen(false); engineRef.current?.togglePhotoMode(true); }} className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-200/35 bg-amber-300/12 py-2 text-[11px] font-semibold text-amber-100"><Camera className="h-3.5 w-3.5" />Photo Mode</button>
              <button type="button" onClick={() => { setPauseOpen(false); engineRef.current?.toggleReplay(true); }} className="flex items-center justify-center gap-1.5 rounded-xl border border-sky-200/35 bg-sky-300/12 py-2 text-[11px] font-semibold text-sky-100"><Film className="h-3.5 w-3.5" />60s Replay</button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {HANDLING_PRESETS.map((hp) => (
                <button key={hp.id} type="button" onClick={() => engineRef.current?.setHandlingPreset(hp.id)} className={`rounded-lg border py-1.5 text-[10px] font-semibold ${hud.handlingPreset === hp.id ? 'border-amber-300 bg-amber-300/20 text-amber-100' : 'border-white/12 text-zinc-300'}`}>{hp.label}</button>
              ))}
            </div>

            <div className="grid grid-cols-5 gap-1">
              {PRESET_LIST.map((p) => (
                <button key={p} type="button" onClick={() => engineRef.current?.setPreset(p)} className={`rounded-lg border py-1.5 text-[9px] font-semibold ${hud.preset === p ? 'border-amber-300 bg-amber-300/20 text-amber-100' : 'border-white/12 text-zinc-400'}`}>{SLICE_PRESETS[p].label}</button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.setLaneAssist(!(hud.laneAssistEnabled ?? true))}
                className={`rounded-lg border py-1.5 text-[10px] font-semibold ${hud.laneAssistEnabled !== false ? 'border-sky-300/55 bg-sky-400/18 text-sky-100' : 'border-white/12 text-zinc-400'}`}
              >
                Lane Assist: {hud.laneAssistEnabled !== false ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.setInfiniteLoop(!(hud.infiniteLoop ?? true))}
                className={`rounded-lg border py-1.5 text-[10px] font-semibold ${hud.infiniteLoop !== false ? 'border-emerald-300/55 bg-emerald-400/18 text-emerald-100' : 'border-white/12 text-zinc-400'}`}
              >
                Endless Loop: {hud.infiniteLoop !== false ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => engineRef.current?.setManualTransmission(!hud.manualTransmission)} className="rounded-lg border border-white/12 py-1.5 text-[10px] font-semibold">{hud.manualTransmission ? 'Manual' : 'Auto'}</button>
              <button type="button" onClick={() => setShowDebug((v) => !v)} className="rounded-lg border border-white/12 py-1.5 text-[10px] font-semibold">Stats [T]: {showDebug ? 'ON' : 'OFF'}</button>
              <button type="button" onClick={() => { setPauseOpen(false); setLauncherOpen(true); }} className="flex items-center justify-center gap-1 rounded-lg border border-amber-200/35 bg-amber-300/12 py-1.5 text-[10px] font-semibold text-amber-100"><SlidersHorizontal className="h-3 w-3" />Launcher</button>
            </div>
          </div>
        </div>
      )}

      {showExitPrompt && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-5 backdrop-blur-md">
          <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-[#0f151e] p-6 text-center">
            <h2 className="font-display text-lg font-bold text-white">Exit Strada Horizon?</h2>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setShowExitPrompt(false)} className="flex-1 rounded-xl border border-white/15 py-2 text-xs font-semibold text-zinc-200">Cancel</button>
              <button type="button" onClick={() => exitAndroidApp()} className="flex-1 rounded-xl bg-rose-500 py-2 text-xs font-bold text-white">Exit</button>
            </div>
          </div>
        </div>
      )}

      {!hud && !engineError && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-center p-5">
          <div className="rounded-full border border-white/15 bg-[#0a0e14]/82 px-4 py-1.5 text-[9px] font-semibold uppercase tracking-[0.28em] text-amber-100">
            Loading Passo Aurelia
          </div>
        </div>
      )}

      {engineError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#080c11]/92 p-5 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-rose-300/25 bg-[#111820] p-7 text-center shadow-2xl">
            <Activity className="mx-auto mb-3 h-7 w-7 text-rose-200" />
            <h2 className="font-display text-xl font-semibold text-white">Engine failed to start</h2>
            <p className="mt-2 break-words rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-[11px] text-rose-200/90">
              {engineError}
            </p>
            <div className="mt-5 flex justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEngineError(null);
                  if (engineRef.current) engineRef.current.retryMount();
                  else window.location.reload();
                }}
                className="flex items-center gap-1.5 rounded-xl bg-amber-300 px-5 py-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#1a1309]"
              >
                <RotateCcw className="h-3.5 w-3.5" />Retry
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-200"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      )}

      {showSummary && hud && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080c]/65 p-4 backdrop-blur-sm">
          <section className="w-full max-w-sm rounded-[28px] border border-amber-200/20 bg-[#0d131a]/95 p-7 text-center shadow-2xl">
            <Flag className="mx-auto mb-3 h-6 w-6 text-amber-200" />
            <div className={`text-[9px] font-bold uppercase tracking-[0.35em] ${hud.checkpoint.failed ? 'text-rose-300' : 'text-amber-200/80'}`}>{hud.checkpoint.failed ? 'Time Expired' : 'Stage Complete'}</div>
            <div className="mt-4 font-telemetry text-4xl font-bold text-white tabular-nums">{formatClock(hud.elapsedS)}</div>
            <div className="mt-1.5 text-[10px] uppercase tracking-[0.2em] text-zinc-400">{distance.toFixed(1)} km · Top {Math.round(finite(hud.topSpeedKmh))} km/h</div>
            <div className="mt-6 flex gap-2">
              <button type="button" onClick={() => engineRef.current?.restartStage()} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#1a1309]"><RotateCcw className="h-3.5 w-3.5" />Drive Again</button>
              <button type="button" onClick={() => setLauncherOpen(true)} className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[10px] font-bold uppercase text-zinc-200">Launcher</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
