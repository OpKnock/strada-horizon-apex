import { resetControlFrame, type ControlFrame } from './InputTypes';

/**
 * Dedicated Desktop Keyboard Input Subsystem.
 * Zero heap allocations inside poll(). Edge-triggered actions latch cleanly and reset on consume.
 */
export class KeyboardController {
  private readonly held = new Set<string>();
  private mounted = false;
  private onUnlock?: () => void;

  // One-shot edge latches
  private edgeShiftUp = false;
  private edgeShiftDown = false;
  private edgeCameraNext = false;
  private edgeLights = false;
  private edgeRadioNext = false;
  private edgePause = false;
  private edgePhoto = false;
  private edgeTelemetry = false;
  private edgeReset = false;

  private readonly _onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.code === 'Escape') {
        (e.target as HTMLElement).blur();
      }
      return;
    }

    this.onUnlock?.();

    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space' ||
      e.code === 'Backspace'
    ) {
      e.preventDefault();
    }

    if (!this.held.has(e.code) && !e.repeat) {
      switch (e.code) {
        case 'KeyX':
        case 'ShiftLeft':
        case 'ShiftRight':
          this.edgeShiftUp = true;
          break;
        case 'KeyZ':
        case 'ControlLeft':
        case 'ControlRight':
          this.edgeShiftDown = true;
          break;
        case 'KeyC':
          this.edgeCameraNext = true;
          break;
        case 'KeyL':
          this.edgeLights = true;
          break;
        case 'KeyM':
          this.edgeRadioNext = true;
          break;
        case 'Escape':
          this.edgePause = true;
          break;
        case 'KeyP':
          this.edgePhoto = true;
          break;
        case 'KeyT':
          this.edgeTelemetry = true;
          break;
        case 'KeyR':
          this.edgeReset = true;
          break;
      }
    }
    this.held.add(e.code);
  };

  private readonly _onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  private readonly _onBlur = () => {
    this.clear();
  };

  public mount(onUnlock?: () => void): void {
    if (this.mounted) return;
    this.onUnlock = onUnlock;
    this.mounted = true;
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  public unmount(): void {
    if (!this.mounted) return;
    this.mounted = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.clear();
  }

  public clear(): void {
    this.held.clear();
    this.edgeShiftUp = false;
    this.edgeShiftDown = false;
    this.edgeCameraNext = false;
    this.edgeLights = false;
    this.edgeRadioNext = false;
    this.edgePause = false;
    this.edgePhoto = false;
    this.edgeTelemetry = false;
    this.edgeReset = false;
  }

  public poll(out: ControlFrame): ControlFrame {
    resetControlFrame(out);
    const h = this.held;
    out.throttle = h.has('KeyW') || h.has('ArrowUp') ? 1 : 0;
    out.brake = h.has('KeyS') || h.has('ArrowDown') ? 1 : 0;
    out.steer =
      (h.has('KeyD') || h.has('ArrowRight') ? 1 : 0) -
      (h.has('KeyA') || h.has('ArrowLeft') ? 1 : 0);
    out.handbrake = h.has('Space') ? 1 : 0;
    out.lookX = (h.has('KeyE') ? 1 : 0) - (h.has('KeyQ') ? 1 : 0);
    out.lookBack = h.has('KeyB');
    out.rewind = h.has('Backspace');
    out.horn = h.has('KeyH');

    out.shiftUp = this.edgeShiftUp; this.edgeShiftUp = false;
    out.shiftDown = this.edgeShiftDown; this.edgeShiftDown = false;
    out.cameraNext = this.edgeCameraNext; this.edgeCameraNext = false;
    out.lights = this.edgeLights; this.edgeLights = false;
    out.radioNext = this.edgeRadioNext; this.edgeRadioNext = false;
    out.pause = this.edgePause; this.edgePause = false;
    out.photo = this.edgePhoto; this.edgePhoto = false;
    out.telemetry = this.edgeTelemetry; this.edgeTelemetry = false;
    out.reset = this.edgeReset; this.edgeReset = false;
    return out;
  }
}
