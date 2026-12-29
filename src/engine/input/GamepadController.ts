import {
  detectActiveGamepad,
  resetControlFrame,
  type ControlFrame,
  type GamepadStatus,
} from './InputTypes';

const STICK_DEADZONE = 0.08;
const STICK_EXPONENT = 1.35;

/**
 * Dedicated Analog Joystick / Gamepad Controller (XInput, DualSense, Bluetooth HID).
 * Zero allocations inside poll(). Drives dual-motor haptic rumble safely when supported.
 */
export class GamepadController {
  public status: GamepadStatus = { connected: false, name: '', index: -1 };
  private mounted = false;
  private lastRumbleMs = 0;

  // Previous button pressed states for clean edge detection (allocated once!)
  private readonly prevBtn = new Uint8Array(20);

  private readonly _onConnect = (e: GamepadEvent) => {
    this.status = {
      connected: true,
      name: e.gamepad.id || `Controller ${e.gamepad.index + 1}`,
      index: e.gamepad.index,
    };
  };

  private readonly _onDisconnect = (e: GamepadEvent) => {
    if (e.gamepad.index === this.status.index) {
      this.status = detectActiveGamepad();
      this.prevBtn.fill(0);
    }
  };

  public mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    this.status = detectActiveGamepad();
    window.addEventListener('gamepadconnected', this._onConnect);
    window.addEventListener('gamepaddisconnected', this._onDisconnect);
  }

  public unmount(): void {
    if (!this.mounted) return;
    this.mounted = false;
    window.removeEventListener('gamepadconnected', this._onConnect);
    window.removeEventListener('gamepaddisconnected', this._onDisconnect);
    this.prevBtn.fill(0);
  }

  public clear(): void {
    this.prevBtn.fill(0);
  }

  private getActivePad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    if (this.status.index >= 0 && pads[this.status.index]?.connected) {
      return pads[this.status.index];
    }
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        this.status = { connected: true, name: p.id || `Controller ${i + 1}`, index: p.index };
        return p;
      }
    }
    if (this.status.connected) {
      this.status = { connected: false, name: '', index: -1 };
    }
    return null;
  }

  private applyDeadzone(raw: number, dz = STICK_DEADZONE, exp = STICK_EXPONENT): number {
    const abs = Math.abs(raw);
    if (abs <= dz) return 0;
    const rescaled = Math.min(1, (abs - dz) / (1 - dz));
    return Math.sign(raw) * Math.pow(rescaled, exp);
  }

  public triggerRumble(weak: number, strong: number, durationMs = 60): void {
    const now = performance.now();
    if (now - this.lastRumbleMs < 45) return;
    const pad = this.getActivePad();
    if (!pad) return;
    const actuator = pad.vibrationActuator as
      | { playEffect?: (type: string, opts: { duration: number; weakMagnitude: number; strongMagnitude: number }) => Promise<unknown> }
      | undefined;
    if (!actuator?.playEffect) return;
    const w = Math.max(0, Math.min(1, weak));
    const s = Math.max(0, Math.min(1, strong));
    if (w < 0.02 && s < 0.02) return;
    this.lastRumbleMs = now;
    void actuator.playEffect('dual-rumble', {
      duration: durationMs,
      weakMagnitude: w,
      strongMagnitude: s,
    }).catch(() => {});
  }

  public poll(out: ControlFrame): ControlFrame {
    resetControlFrame(out);
    const pad = this.getActivePad();
    if (!pad) return out;

    const btnPressed = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const btnEdge = (idx: number): boolean => {
      const nowP = btnPressed(idx) ? 1 : 0;
      const edge = nowP === 1 && this.prevBtn[idx] === 0;
      this.prevBtn[idx] = nowP;
      return edge;
    };

    // Analog steering (Left Stick X) + analog triggers (RT = throttle, LT = brake)
    out.steer = this.applyDeadzone(pad.axes[0] ?? 0);
    out.throttle = pad.buttons[7]?.value ?? 0;
    out.brake = pad.buttons[6]?.value ?? 0;
    out.lookX = this.applyDeadzone(pad.axes[2] ?? 0, 0.14, 1.0);

    // Standard XInput / DualSense button mapping
    out.handbrake = btnPressed(0) ? 1 : 0; // A / Cross
    out.lookBack = btnPressed(1); // B / Circle
    out.rewind = btnPressed(2); // X / Square
    out.cameraNext = btnEdge(3); // Y / Triangle
    out.shiftDown = btnEdge(4); // LB / L1
    out.shiftUp = btnEdge(5); // RB / R1
    out.pause = btnEdge(9); // Start / Options
    out.lights = btnEdge(12); // D-Pad Up
    out.reset = btnEdge(13); // D-Pad Down
    if (btnEdge(14) || btnEdge(15)) out.radioNext = true; // D-Pad Left/Right
    out.horn = btnPressed(10); // L3 stick press

    return out;
  }
}
