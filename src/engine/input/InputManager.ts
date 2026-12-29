import {
  createEmptyControlFrame,
  resetControlFrame,
  type ControlFrame,
  type InputMode,
  type TouchConfig,
  type GamepadStatus,
  loadSavedInputMode,
  loadTouchConfig,
  saveInputMode,
  saveTouchConfig,
} from './InputTypes';
import { KeyboardController } from './KeyboardController';
import { TouchController } from './TouchController';
import { GamepadController } from './GamepadController';

/**
 * Unified input coordinator that mounts strictly ONE active controller subsystem at a time
 * (Keyboard, Touch, or Gamepad) and outputs a Zero-GC ControlFrame.
 */
export class InputManager {
  public mode: InputMode;
  public readonly keyboard = new KeyboardController();
  public readonly touch = new TouchController();
  public readonly gamepad = new GamepadController();
  public frame: ControlFrame = createEmptyControlFrame();

  private onUnlock?: () => void;
  private mounted = false;

  constructor(initialMode?: InputMode) {
    this.mode = initialMode ?? loadSavedInputMode() ?? 'keyboard';
    this.touch.setConfig(loadTouchConfig());
  }

  public mount(onUnlock?: () => void): void {
    this.onUnlock = onUnlock;
    this.mounted = true;
    this.applyActiveController();
  }

  public setMode(mode: InputMode, persist = true): void {
    this.mode = mode;
    if (persist) saveInputMode(mode);
    if (this.mounted) this.applyActiveController();
  }

  public setTouchConfig(partial: Partial<TouchConfig>): void {
    const next: TouchConfig = { ...this.touch.config, ...partial };
    this.touch.setConfig(next);
    saveTouchConfig(next);
  }

  private applyActiveController(): void {
    this.keyboard.unmount();
    this.touch.unmount();
    this.gamepad.unmount();

    if (this.mode === 'keyboard') {
      this.keyboard.mount(this.onUnlock);
    } else if (this.mode === 'touch') {
      this.touch.mount();
    } else if (this.mode === 'gamepad') {
      this.gamepad.mount();
    }
    // Always mount keyboard in background and merge axes into the frame when the
    // active controller produces no input, so WASD/arrows always drive on desktop.
    if (this.mode !== 'keyboard') {
      this.keyboard.mount(this.onUnlock);
    }
  }

  public getGamepadStatus(): GamepadStatus {
    return this.gamepad.status;
  }

  public poll(): ControlFrame {
    resetControlFrame(this.frame);
    // Always try to include keyboard input as a fallback — if the active mode's
    // controller has zero throttle/brake/steer and keyboard has values, use them.
    const byMode = this.mode === 'keyboard' ? this.keyboard :
                   this.mode === 'touch' ? this.touch : this.gamepad;
    const ctrl = byMode.poll(this.frame);

    // If the active controller produced zero meaningful movement and keyboard has
    // input, prefer keyboard so the user can always drive with WASD/arrows.
    const hasActiveInput = ctrl.throttle !== 0 || ctrl.brake !== 0 || Math.abs(ctrl.steer) > 0.1 || ctrl.handbrake !== 0;
    if (!hasActiveInput) {
      const k = this.keyboard.poll(createEmptyControlFrame());
      if (k.throttle !== 0 || k.brake !== 0 || Math.abs(k.steer) > 0.1) {
        this.frame.throttle = k.throttle;
        this.frame.brake = k.brake;
        this.frame.steer = k.steer;
        this.frame.handbrake = k.handbrake;
      }
    }
    return this.frame;
  }

  public zeroAll(): void {
    this.keyboard.clear();
    this.touch.clear();
    this.gamepad.clear();
    // Reset the shared frame so no stale edges persist after pause/suspend
    this.frame = createEmptyControlFrame();
    this.frame.throttle = 0;
    this.frame.brake = 0;
    this.frame.steer = 0;
    this.frame.handbrake = 0;
    this.frame.shiftUp = false;
    this.frame.shiftDown = false;
    this.frame.rewind = false;
    this.frame.horn = false;
  }

  public rumble(weak: number, strong: number, durationMs = 60): void {
    if (this.mode === 'gamepad') {
      this.gamepad.triggerRumble(weak, strong, durationMs);
    }
  }

  public dispose(): void {
    this.mounted = false;
    this.keyboard.unmount();
    this.touch.unmount();
    this.gamepad.unmount();
  }
}
