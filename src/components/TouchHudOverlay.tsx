import { type PointerEvent as ReactPointerEvent, useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pause, RotateCcw, Undo2 } from 'lucide-react';
import type { TouchController } from '../engine/input/TouchController';
import type { TouchConfig } from '../engine/input/InputTypes';
import { triggerHaptic } from '../platform/androidBridge';

interface Props {
  controller: TouchController;
  config: TouchConfig;
  manualTransmission: boolean;
  onPause: () => void;
  onReset: () => void;
  onCamera: () => void;
}

/**
 * Dedicated multi-touch gameplay HUD overlay.
 * Enforces strict pointerId isolation + setPointerCapture + continuous Slide-to-Brake pedals.
 * All hit targets strictly >= 48px × 48px with env(safe-area-inset-*) padding.
 */
export function TouchHudOverlay({
  controller,
  config,
  manualTransmission,
  onPause,
  onReset,
  onCamera,
}: Props) {
  const [steerUi, setSteerUi] = useState(0);
  const [gasUi, setGasUi] = useState(0);
  const [brakeUi, setBrakeUi] = useState(0);
  const [handUi, setHandUi] = useState(false);

  const steerPtrRef = useRef<number | null>(null);
  const pedalPtrRef = useRef<number | null>(null);
  const wheelAngleRef = useRef(0);
  const wheelStartRef = useRef(0);

  const btnLeftRef = useRef(false);
  const btnRightRef = useRef(false);

  const op = config.opacity;
  const sc = config.scale;
  const hap = config.haptics;

  const updateSlider = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const norm = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
    // Subtle center detent
    const out = Math.abs(norm) < 0.08 ? 0 : norm;
    controller.setSteer(out);
    setSteerUi(out);
  };

  const onSliderDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    steerPtrRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSlider(e);
  };

  const onSliderMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPtrRef.current !== e.pointerId) return;
    e.preventDefault();
    updateSlider(e);
  };

  const onSliderUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPtrRef.current !== e.pointerId) return;
    steerPtrRef.current = null;
    controller.setSteer(0);
    setSteerUi(0);
  };

  const onWheelDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    steerPtrRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    wheelStartRef.current = Math.atan2(
      e.clientY - (rect.top + rect.height / 2),
      e.clientX - (rect.left + rect.width / 2),
    );
  };

  const onWheelMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPtrRef.current !== e.pointerId) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cur = Math.atan2(
      e.clientY - (rect.top + rect.height / 2),
      e.clientX - (rect.left + rect.width / 2),
    );
    let delta = cur - wheelStartRef.current;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const clamped = Math.max(-1.1, Math.min(1.1, delta));
    wheelAngleRef.current = clamped;
    const norm = clamped / 1.1;
    controller.setSteer(norm);
    setSteerUi(norm);
  };

  const onWheelUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (steerPtrRef.current !== e.pointerId) return;
    steerPtrRef.current = null;
    wheelAngleRef.current = 0;
    controller.setSteer(0);
    setSteerUi(0);
  };

  const applySplitSteer = () => {
    const val = (btnRightRef.current ? 1 : 0) - (btnLeftRef.current ? 1 : 0);
    controller.setSteer(val);
    setSteerUi(val);
  };

  // Continuous Slide-to-Brake vertical pedal zone: top half = GAS, bottom half = BRAKE/REV
  const updatePedalCluster = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - rect.top) / Math.max(1, rect.height);
    if (y < 0.56) {
      const g = Math.max(0.15, Math.min(1, 1 - y / 0.56));
      controller.setPedals(Math.max(0.82, g), 0);
      setGasUi(Math.max(0.82, g));
      setBrakeUi(0);
    } else {
      const b = Math.max(0.25, Math.min(1, (y - 0.52) / 0.48));
      controller.setPedals(0, Math.max(0.85, b));
      setGasUi(0);
      setBrakeUi(Math.max(0.85, b));
    }
  };

  const onPedalDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    pedalPtrRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updatePedalCluster(e);
  };

  const onPedalMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pedalPtrRef.current !== e.pointerId) return;
    e.preventDefault();
    updatePedalCluster(e);
  };

  const onPedalUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pedalPtrRef.current !== e.pointerId) return;
    pedalPtrRef.current = null;
    controller.setPedals(0, 0);
    setGasUi(0);
    setBrakeUi(0);
  };

  const steerBlock = (
    <div
      className="touch-surface pointer-events-auto flex flex-col justify-end"
      style={{ opacity: op, transform: `scale(${sc})`, transformOrigin: config.swapLayout ? 'bottom right' : 'bottom left' }}
    >
      {config.steeringMode === 'slider' && (
        <div
          onPointerDown={onSliderDown}
          onPointerMove={onSliderMove}
          onPointerUp={onSliderUp}
          onPointerCancel={onSliderUp}
          className="relative flex h-[74px] w-[224px] items-center rounded-2xl border border-white/25 bg-black/40 px-3 backdrop-blur-md"
        >
          <div className="h-1.5 w-full rounded-full bg-white/20" />
          <div className="absolute left-1/2 top-3 bottom-3 w-0.5 -translate-x-1/2 bg-amber-300/60" />
          <div
            className="absolute top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-200 bg-amber-400/35 shadow-lg"
            style={{ left: `${50 + steerUi * 40}%` }}
          />
          <span className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 text-[9px] font-bold uppercase tracking-widest text-white/60">
            Steer
          </span>
        </div>
      )}

      {config.steeringMode === 'wheel' && (
        <div
          onPointerDown={onWheelDown}
          onPointerMove={onWheelMove}
          onPointerUp={onWheelUp}
          onPointerCancel={onWheelUp}
          className="relative flex h-[132px] w-[132px] items-center justify-center rounded-full border-[10px] border-white/30 bg-black/35 backdrop-blur-md"
          style={{ transform: `rotate(${steerUi * 68}deg)` }}
        >
          <div className="h-3 w-3 rounded-full bg-amber-300" />
          <div className="absolute top-0 h-5 w-2 rounded-full bg-amber-300" />
          <div className="absolute inset-x-3 h-2 rounded-full bg-white/25" />
        </div>
      )}

      {config.steeringMode === 'buttons' && (
        <div className="flex gap-3">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              btnLeftRef.current = true;
              applySplitSteer();
            }}
            onPointerUp={() => { btnLeftRef.current = false; applySplitSteer(); }}
            onPointerCancel={() => { btnLeftRef.current = false; applySplitSteer(); }}
            className={`flex h-[68px] w-[78px] items-center justify-center rounded-2xl border backdrop-blur-md ${
              steerUi < -0.1 ? 'border-amber-200 bg-amber-400/40 text-white' : 'border-white/25 bg-black/40 text-white/85'
            }`}
            aria-label="Steer Left"
          >
            <ChevronLeft className="h-8 w-8" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              btnRightRef.current = true;
              applySplitSteer();
            }}
            onPointerUp={() => { btnRightRef.current = false; applySplitSteer(); }}
            onPointerCancel={() => { btnRightRef.current = false; applySplitSteer(); }}
            className={`flex h-[68px] w-[78px] items-center justify-center rounded-2xl border backdrop-blur-md ${
              steerUi > 0.1 ? 'border-amber-200 bg-amber-400/40 text-white' : 'border-white/25 bg-black/40 text-white/85'
            }`}
            aria-label="Steer Right"
          >
            <ChevronRight className="h-8 w-8" />
          </button>
        </div>
      )}

      {config.steeringMode === 'gyro' && (
        <div className="flex flex-col items-start gap-2">
          {controller.gyroStatus !== 'granted' && (
            <button
              type="button"
              onClick={() => void controller.requestGyroPermission()}
              className="min-h-[48px] rounded-xl border border-amber-300/60 bg-amber-500/25 px-4 text-[11px] font-bold uppercase tracking-wider text-amber-100 backdrop-blur-md"
            >
              Enable Tilt Steering
            </button>
          )}
          <div className="rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-[10px] font-semibold uppercase tracking-widest text-amber-200 backdrop-blur-md">
            Tilt Gyro Active
          </div>
        </div>
      )}
    </div>
  );

  const pedalBlock = (
    <div
      className="touch-surface pointer-events-auto flex items-end gap-2.5"
      style={{ opacity: op, transform: `scale(${sc})`, transformOrigin: config.swapLayout ? 'bottom left' : 'bottom right' }}
    >
      {/* Auxiliary buttons column (>= 48x48 hit targets) */}
      <div className="flex flex-col gap-2">
        {manualTransmission && (
          <div className="flex gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                controller.pulseShiftDown();
                triggerHaptic('selection', hap);
              }}
              aria-label="Shift down"
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/25 bg-black/45 text-white backdrop-blur-md active:bg-amber-400/35"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                controller.pulseShiftUp();
                triggerHaptic('selection', hap);
              }}
              aria-label="Shift up"
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-200/40 bg-black/45 text-amber-100 backdrop-blur-md active:bg-amber-400/35"
            >
              <ChevronUp className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="flex gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              controller.setRewind(true);
              triggerHaptic('light', hap);
            }}
            onPointerUp={() => controller.setRewind(false)}
            onPointerCancel={() => controller.setRewind(false)}
            aria-label="Rewind"
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/25 bg-black/45 text-white backdrop-blur-md active:bg-sky-400/35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              controller.setHandbrake(true);
              setHandUi(true);
              triggerHaptic('medium', hap);
            }}
            onPointerUp={() => { controller.setHandbrake(false); setHandUi(false); }}
            onPointerCancel={() => { controller.setHandbrake(false); setHandUi(false); }}
            aria-label="Handbrake"
            className={`flex h-12 w-14 items-center justify-center rounded-xl border text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md ${
              handUi ? 'border-rose-300 bg-rose-500/50 text-white' : 'border-rose-300/40 bg-black/45 text-rose-200'
            }`}
          >
            HB
          </button>
        </div>
      </div>

      {/* Continuous Slide-to-Brake Vertical Gas / Brake Cluster */}
      <div
        onPointerDown={onPedalDown}
        onPointerMove={onPedalMove}
        onPointerUp={onPedalUp}
        onPointerCancel={onPedalUp}
        className="flex h-[176px] w-[86px] flex-col overflow-hidden rounded-2xl border border-white/30 bg-black/38 backdrop-blur-md"
        aria-label="Accelerator and brake pedals"
      >
        <div
          className={`flex flex-[1.15] flex-col items-center justify-center border-b border-white/20 text-[10px] font-extrabold uppercase tracking-widest transition-colors ${
            gasUi > 0 ? 'bg-emerald-500/45 text-white' : 'text-emerald-200/90'
          }`}
        >
          <span>GAS</span>
        </div>
        <div
          className={`flex flex-1 flex-col items-center justify-center text-[10px] font-extrabold uppercase tracking-widest transition-colors ${
            brakeUi > 0 ? 'bg-rose-500/50 text-white' : 'text-rose-200/90'
          }`}
        >
          <span>BRK</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="safe-hud-inset pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Touch quick utility buttons (Camera / Reset / Pause) — >= 48px */}
      <div className="pointer-events-auto ml-auto mt-11 flex gap-2 sm:mt-12" style={{ opacity: Math.max(0.55, op) }}>
        <button
          type="button"
          onClick={onCamera}
          aria-label="Switch camera"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md"
        >
          <Camera className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onReset}
          aria-label="Reset car"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onPause}
          aria-label="Pause"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-200/35 bg-black/45 text-amber-200 backdrop-blur-md"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom Ergonomic Steering & Pedals */}
      <div className="flex items-end justify-between gap-3">
        {config.swapLayout ? (
          <>
            {pedalBlock}
            {steerBlock}
          </>
        ) : (
          <>
            {steerBlock}
            {pedalBlock}
          </>
        )}
      </div>
    </div>
  );
}
