import React, { useEffect, useRef, useState } from "react";
import { Camera, Radio, X } from "lucide-react";

export interface CameraPiPProps {
  stream: MediaStream | null;
  continuousCam: boolean;
  onToggleContinuous: () => void;
  onSnapPhoto: () => void;
  onCloseCamera: () => void;
}

export const CameraPiP: React.FC<CameraPiPProps> = ({
  stream,
  continuousCam,
  onToggleContinuous,
  onSnapPhoto,
  onCloseCamera,
}) => {
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const [pos, setPos] = useState({ x: 12, y: 12 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 12, origY: 12 });

  useEffect(() => {
    const el = pipVideoRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    void el.play().catch(() => undefined);
  }, [stream]);

  if (!stream) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({
      x: Math.max(4, Math.min(220, dragRef.current.origX - dx)),
      y: Math.max(4, Math.min(220, dragRef.current.origY + dy)),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      style={{ right: `${pos.x}px`, top: `${pos.y}px` }}
      className="absolute z-20 w-32 sm:w-40 rounded-2xl overflow-hidden border-2 border-[#22D3EE] bg-black shadow-2xl touch-none cursor-grab active:cursor-grabbing"
    >
      <div className="relative aspect-[3/4] bg-black">
        <video
          ref={pipVideoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
        />

        {/* Top badge + close */}
        <div className="absolute top-1.5 inset-x-1.5 flex items-center justify-between gap-1">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold inline-flex items-center gap-1 ${
              continuousCam
                ? "bg-[#EF4444] text-white"
                : "bg-black/70 text-[#22D3EE]"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                continuousCam ? "bg-white animate-pulse" : "bg-[#22D3EE]"
              }`}
            />
            <span>1fps</span>
          </span>
          <button
            type="button"
            onClick={onCloseCamera}
            aria-label="Close camera"
            className="w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom quick actions */}
        <div className="absolute bottom-1.5 inset-x-1.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={onToggleContinuous}
            aria-label="Toggle 1fps"
            className={`h-9 flex-1 rounded-xl text-[11px] font-mono font-bold flex items-center justify-center gap-1 ${
              continuousCam
                ? "bg-[#EF4444] text-white"
                : "bg-black/75 text-white border border-white/25"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onSnapPhoto}
            aria-label="Send frame"
            className="h-9 flex-1 rounded-xl bg-[#22D3EE] text-[#0B0D10] flex items-center justify-center"
          >
            <Camera className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
