import {
  DEFAULT_TOUCH_CONFIG,
  resetControlFrame,
  type ControlFrame,
  type TouchConfig,
} from './InputTypes';

export type GyroPermissionState = 'unknown' | 'granted' | 'denied' | 'unsupported';

/**
 * Dedicated Mobile & Tablet Touch + Gyroscope Controller.
 * Zero heap allocations inside poll(). Multi-touch pointer isolation is enforced in TouchHudOverlay.
 */
export class TouchController {
  public config: TouchConfig = { ...DEFAULT_TOUCH_CONFIG };
  public gyroStatus: GyroPermissionState = 'unknown';

  private steerValue = 0; // -1..1 from slider, wheel, or buttons
  private gyroSteer = 0; // filtered -1..1 from DeviceOrientationEvent
  private throttle = 0;
  private brake = 0;
  private handbrake = 0;
  private rewind = false;
  private horn = false;

  // One-shot latches
  private edgeShiftUp = false;
  private edgeShiftDown = false;
  private edgeCameraNext = false;
  private edgeReset = false;
  private edgePause = false;
  private edgeLights = false;
  private edgeRadioNext = false;

  private mounted = false;
  private gyroListening = false;

  private readonly _onOrientation = (e: DeviceOrientationEvent) => {
    if (this.config.steeringMode !== 'gyro') return;
    // Landscape orientation calibration: use beta (tilt left/right in landscape) or gamma fallback
    const angle = typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : (window.orientation as number | undefined) ?? 90;
    let tiltDeg = 0;
    if (angle === 90 || angle === -270) {
      tiltDeg = e.beta ?? 0;
    } else if (angle === -90 || angle === 270) {
      tiltDeg = -(e.beta ?? 0);
    } else {
      tiltDeg = e.gamma ?? 0;
    }

    // ±3° deadzone to prevent rest-jitter
    const dz = 3.0;
    const absT = Math.abs(tiltDeg);
    let norm = 0;
    if (absT > dz) {
      const range = 28.0 / Math.max(0.6, this.config.gyroSensitivity);
      norm = Math.sign(tiltDeg) * Math.min(1, (absT - dz) / range);
    }
    // Exponential moving average low-pass filter
    this.gyroSteer = this.gyroSteer * 0.78 + norm * 0.22;
  };

  public mount(): void {
    if (this.mounted) return;
    this.mounted = true;
    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      const needsPerm = typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === 'function';
      if (!needsPerm) {
        this.enableGyroListener();
      }
    } else {
      this.gyroStatus = 'unsupported';
    }
  }

  public unmount(): void {
    if (!this.mounted) return;
    this.mounted = false;
    this.disableGyroListener();
    this.clear();
  }

  public async requestGyroPermission(): Promise<GyroPermissionState> {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      this.gyroStatus = 'unsupported';
      return this.gyroStatus;
    }
    const api = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof api.requestPermission === 'function') {
      try {
        const res = await api.requestPermission();
        this.gyroStatus = res === 'granted' ? 'granted' : 'denied';
        if (this.gyroStatus === 'granted') this.enableGyroListener();
      } catch {
        this.gyroStatus = 'denied';
      }
    } else {
      this.gyroStatus = 'granted';
      this.enableGyroListener();
    }
    return this.gyroStatus;
  }

  private enableGyroListener(): void {
    if (this.gyroListening || typeof window === 'undefined') return;
    this.gyroListening = true;
    window.addEventListener('deviceorientation', this._onOrientation, true);
    if (this.gyroStatus === 'unknown') this.gyroStatus = 'granted';
  }

  private disableGyroListener(): void {
    if (!this.gyroListening || typeof window === 'undefined') return;
    this.gyroListening = false;
    window.removeEventListener('deviceorientation', this._onOrientation, true);
  }

  public setConfig(cfg: TouchConfig): void {
    this.config = { ...cfg };
    if (cfg.steeringMode === 'gyro' && this.mounted && !this.gyroListening && this.gyroStatus !== 'denied' && this.gyroStatus !== 'unsupported') {
      void this.requestGyroPermission();
    }
  }

  // --- Called directly by TouchHudOverlay multi-touch PointerEvents ---
  public setSteer(v: number): void {
    this.steerValue = v < -1 ? -1 : v > 1 ? 1 : v;
  }

  public setPedals(throttle: number, brake: number): void {
    this.throttle = throttle < 0 ? 0 : throttle > 1 ? 1 : throttle;
    this.brake = brake < 0 ? 0 : brake > 1 ? 1 : brake;
  }

  public setHandbrake(active: boolean): void {
    this.handbrake = active ? 1 : 0;
  }

  public setRewind(active: boolean): void {
    this.rewind = active;
  }

  public setHorn(active: boolean): void {
    this.horn = active;
  }

  public pulseShiftUp(): void { this.edgeShiftUp = true; }
  public pulseShiftDown(): void { this.edgeShiftDown = true; }
  public pulseCameraNext(): void { this.edgeCameraNext = true; }
  public pulseReset(): void { this.edgeReset = true; }
  public pulsePause(): void { this.edgePause = true; }
  public pulseLights(): void { this.edgeLights = true; }
  public pulseRadioNext(): void { this.edgeRadioNext = true; }

  public clear(): void {
    this.steerValue = 0;
    this.gyroSteer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.rewind = false;
    this.horn = false;
    this.edgeShiftUp = false;
    this.edgeShiftDown = false;
    this.edgeCameraNext = false;
    this.edgeReset = false;
    this.edgePause = false;
    this.edgeLights = false;
    this.edgeRadioNext = false;
  }

  public poll(out: ControlFrame): ControlFrame {
    resetControlFrame(out);
    out.steer = this.config.steeringMode === 'gyro' ? this.gyroSteer : this.steerValue;
    out.throttle = this.throttle;
    out.brake = this.brake;
    out.handbrake = this.handbrake;
    out.rewind = this.rewind;
    out.horn = this.horn;
    out.shiftUp = this.edgeShiftUp; this.edgeShiftUp = false;
    out.shiftDown = this.edgeShiftDown; this.edgeShiftDown = false;
    out.cameraNext = this.edgeCameraNext; this.edgeCameraNext = false;
    out.reset = this.edgeReset; this.edgeReset = false;
    out.pause = this.edgePause; this.edgePause = false;
    out.lights = this.edgeLights; this.edgeLights = false;
    out.radioNext = this.edgeRadioNext; this.edgeRadioNext = false;
    return out;
  }
}
