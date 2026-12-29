interface Props {
  speedKmh: number;
  impactFlash: number; // 0..1 brief red/amber impact flash on heavy crashes
}

/**
 * Pure optical speed cues (zero anime white speed streaks):
 * - Very subtle dark edge vignette above 170 km/h
 * - Brief red/amber flash on heavy crashes
 */
export function SpeedOverlay({ speedKmh, impactFlash }: Props) {
  const t = Math.max(0, Math.min(1, (speedKmh - 170) / 100));
  const vignette = t * t * (3 - 2 * t); // smoothstep(170, 270, speedKmh)

  if (vignette < 0.01 && impactFlash < 0.02) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[5] overflow-hidden" aria-hidden="true">
      {vignette > 0.01 && (
        <div
          className="absolute inset-0"
          style={{
            opacity: vignette * 0.42,
            background:
              'radial-gradient(ellipse 72% 68% at 50% 50%, rgba(0,0,0,0) 60%, rgba(4,6,12,0.52) 92%, rgba(2,4,8,0.85) 100%)',
          }}
        />
      )}

      {impactFlash > 0.02 && (
        <div
          className="absolute inset-0 mix-blend-screen"
          style={{
            opacity: impactFlash * 0.55,
            background:
              'radial-gradient(ellipse 76% 76% at 50% 50%, rgba(255,155,60,0.20) 20%, rgba(255,48,28,0.56) 80%, rgba(220,38,38,0.68) 100%)',
          }}
        />
      )}
    </div>
  );
}
