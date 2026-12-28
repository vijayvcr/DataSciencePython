import { PLAYER_COLORS } from "@/lib/client";
import { HEAT_COLS, HEAT_ROWS, type Hit } from "@/lib/model";
import { COURT_WIDTH, NET_Y } from "@/lib/court";
import type { PlayerId } from "@/lib/scoring";

/** Half court seen from the player's side, net at the top. */
export function Heatmap({ player, values, hits = [] }: { player: PlayerId; values: number[]; hits?: Hit[] }) {
  const W = 122;
  const H = 134;
  const cw = W / HEAT_COLS;
  const ch = H / HEAT_ROWS;
  const sx = W / COURT_WIDTH;
  const sy = H / NET_Y;
  return (
    <svg viewBox={`-4 -10 ${W + 8} ${H + 14}`} className="w-full" role="img" aria-label="Court coverage heatmap">
      <text x={W / 2} y={-3} textAnchor="middle" fontSize="7" fill="#5c6d63">
        Net
      </text>
      <rect width={W} height={H} fill="#0d4a36" rx="2" />
      {values.map((v, i) => (
        <rect key={i} x={(i % HEAT_COLS) * cw} y={Math.floor(i / HEAT_COLS) * ch} width={cw + 0.3} height={ch + 0.3} fill={PLAYER_COLORS[player]} opacity={v * 0.9} />
      ))}
      <g stroke="white" strokeOpacity="0.55" strokeWidth="0.8" fill="none">
        <rect width={W} height={H} />
        <line x1={0} y1={1.98 * sy} x2={W} y2={1.98 * sy} />
        <line x1={0} y1={(NET_Y - 0.76) * sy} x2={W} y2={(NET_Y - 0.76) * sy} />
        <line x1={W / 2} y1={1.98 * sy} x2={W / 2} y2={H} />
        <line x1={0.46 * sx} y1={0} x2={0.46 * sx} y2={H} />
        <line x1={W - 0.46 * sx} y1={0} x2={W - 0.46 * sx} y2={H} />
      </g>
      <line x1={-3} y1={0} x2={W + 3} y2={0} stroke="white" strokeWidth="2" />
      {hits.slice(0, 150).map((h, i) =>
        h.x !== null && h.y !== null ? (
          <circle key={i} cx={Math.min(W, Math.max(0, h.x * sx))} cy={Math.min(H, Math.max(0, h.y * sy))} r="1.6" fill="white" stroke="#083226" strokeWidth="0.5" />
        ) : null,
      )}
    </svg>
  );
}
