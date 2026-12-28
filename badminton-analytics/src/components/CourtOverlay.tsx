"use client";

import { useRef, useState } from "react";
import { PLAYER_COLORS } from "@/lib/client";
import { COURT_CORNERS, COURT_WIDTH, NET_Y, courtLines, homography, project, type Corners, type Point } from "@/lib/court";
import type { PlayerId } from "@/lib/scoring";
import type { TrackedPlayer } from "@/lib/tracking";

const LABELS = ["Near left", "Near right", "Far right", "Far left"];

export function CourtOverlay({
  corners,
  onChange,
  players = [],
  names = {},
  shuttle,
}: {
  corners: Corners;
  onChange?: (c: Corners) => void;
  players?: TrackedPlayer[];
  names?: Partial<Record<PlayerId, string>>;
  shuttle?: Point | null;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const h = homography(COURT_CORNERS, corners);
  const toSvg = (p: Point) => {
    const q = project(h!, p);
    return { x: q.x * 1000, y: q.y * 1000 };
  };

  function move(e: React.PointerEvent) {
    if (drag === null || !onChange || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const next = [...corners] as Corners;
    next[drag] = {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
    onChange(next);
  }

  const net = h ? [toSvg({ x: 0, y: NET_Y }), toSvg({ x: COURT_WIDTH, y: NET_Y })] : null;

  return (
    <div className="absolute inset-0">
      <svg
        ref={ref}
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className={`absolute inset-0 h-full w-full ${onChange ? "touch-none" : "pointer-events-none"}`}
        onPointerMove={move}
        onPointerUp={() => setDrag(null)}
        onPointerLeave={() => setDrag(null)}
      >
        {h
          ? courtLines().map(([a, b], i) => {
              const p = toSvg(a);
              const q = toSvg(b);
              return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#f2b632" strokeOpacity={onChange ? 0.95 : 0.45} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
            })
          : null}
        {net ? <line x1={net[0].x} y1={net[0].y} x2={net[1].x} y2={net[1].y} stroke="white" strokeWidth={3} vectorEffect="non-scaling-stroke" /> : null}
        {players.map((p) => (
          <rect
            key={p.player}
            x={p.box.x * 1000}
            y={p.box.y * 1000}
            width={p.box.w * 1000}
            height={p.box.h * 1000}
            fill="none"
            stroke={PLAYER_COLORS[p.player]}
            strokeWidth={2.5}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {onChange
          ? corners.map((c, i) => (
              <ellipse
                key={i}
                cx={c.x * 1000}
                cy={c.y * 1000}
                rx={22}
                ry={38}
                fill="rgba(242,182,50,0.35)"
                stroke="white"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                className="cursor-grab"
                aria-label={LABELS[i]}
                onPointerDown={(e) => {
                  (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId);
                  setDrag(i);
                }}
              />
            ))
          : null}
      </svg>
      {players.map((p) => (
        <span
          key={p.player}
          className="pointer-events-none absolute -translate-y-full whitespace-nowrap rounded px-1.5 text-[11px] font-semibold text-black"
          style={{ left: `${p.box.x * 100}%`, top: `${p.box.y * 100}%`, background: PLAYER_COLORS[p.player] }}
        >
          {names[p.player]}
        </span>
      ))}
      {shuttle ? (
        <span
          className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-red-400"
          style={{ left: `${shuttle.x * 100}%`, top: `${shuttle.y * 100}%` }}
        />
      ) : null}
    </div>
  );
}
