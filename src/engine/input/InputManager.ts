import { GamepadController } from './GamepadController';
import {
  createEmptyControlFrame,
  loadSavedInputMode,
  loadTouchConfig,
  saveInputMode,
  saveTouchConfig,
  type ControlFrame,
  type GamepadStatus,
  type InputMode,
  type TouchConfig,
} from './InputTypes';
import { KeyboardController } from './KeyboardController';
import { TouchController } from './TouchController';

/**
 * Unified input coordinator that mounts strictly ONE active controller subsystem at a time
 * (Keyboard, Touch, or Gamepad) and outputs a Zero-GC ControlFrame.
 */
export class InputManager {
  public mode: InputMode;
  public readonly keyboard = new KeyboardController();
  public readonly touch = new TouchController();
  public readonly gamepad = new GamepadController();
  public readonly frame: ControlFrame = createEmptyControlFrame();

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
      // Keep Escape / R / T convenience key listener lightweight ONLY? No — strictly isolate!
    } else if (this.mode === 'gamepad') {
      this.gamepad.mount();
    }
  }

  public getGamepadStatus(): GamepadStatus {
    return this.gamepad.status;
  }

  public poll(): ControlFrame {
    if (this.mode === 'keyboard') return this.keyboard.poll(this.frame);
    if (this.mode === 'touch') return this.touch.poll(this.frame);
    return this.gamepad.poll(this.frame);
  }

  public zeroAll(): void {
    this.keyboard.clear();
    this.touch.clear();
    this.gamepad.clear();
    this.frame.throttle = 0;
    this.frame.brake = 0;
    this.frame.steer = 0;
    this.frame.handbrake = 0;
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
