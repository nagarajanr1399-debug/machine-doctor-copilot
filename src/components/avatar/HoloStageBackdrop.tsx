import React, { useEffect, useRef } from "react";

interface Props {
  cameraActive: boolean;
  camStream: MediaStream | null;
}

export const HoloStageBackdrop: React.FC<Props> = ({ cameraActive, camStream }) => {
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = bgVideoRef.current;
    if (!el) return;
    if (cameraActive && camStream) {
      if (el.srcObject !== camStream) {
        el.srcObject = camStream;
      }
      void el.play().catch(() => undefined);
    } else {
      el.srcObject = null;
    }
  }, [cameraActive, camStream]);

  return (
    <div className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none" aria-hidden="true">
      {/* Live camera feed blurred behind the hologram stage when active */}
      {cameraActive && camStream && (
        <video
          ref={bgVideoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-45"
        />
      )}

      {/* Dark contrast overlay scrim */}
      <div className="holo-stage-scrim absolute inset-0" />

      {/* 3D Perspective Holographic Grid Floor */}
      <div className="holo-grid-stage">
        <div className="holo-grid-floor" />
      </div>
    </div>
  );
};
