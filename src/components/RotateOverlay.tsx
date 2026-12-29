import { RotateCw } from 'lucide-react';

export function RotateOverlay() {
  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#090b10]/96 p-6 text-center backdrop-blur-xl"
      role="alert"
      aria-live="assertive"
    >
      <div className="mb-5 inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-300/40 bg-amber-300/12 text-amber-200">
        <RotateCw className="h-8 w-8 animate-spin" style={{ animationDuration: '4s' }} />
      </div>
      <h2 className="font-display text-xl font-bold uppercase tracking-[0.2em] text-white">
        Rotate Device to Landscape
      </h2>
      <p className="mt-2 max-w-xs text-xs leading-relaxed text-zinc-400">
        Strada Horizon is designed for widescreen landscape driving. Game audio and physics are paused until you rotate.
      </p>
    </div>
  );
}
