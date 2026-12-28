export type Point = { x: number; y: number };

/** Image-space corners in normalized 0..1 coordinates: near-left, near-right, far-right, far-left. */
export type Corners = [Point, Point, Point, Point];

export const COURT_WIDTH = 6.1;
export const COURT_LENGTH = 13.4;
export const NET_Y = COURT_LENGTH / 2;

export const DEFAULT_CORNERS: Corners = [
  { x: 0.08, y: 0.94 },
  { x: 0.92, y: 0.94 },
  { x: 0.66, y: 0.42 },
  { x: 0.34, y: 0.42 },
];

export const COURT_CORNERS: Corners = [
  { x: 0, y: 0 },
  { x: COURT_WIDTH, y: 0 },
  { x: COURT_WIDTH, y: COURT_LENGTH },
  { x: 0, y: COURT_LENGTH },
];

export type Homography = number[];

function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let c = col; c <= n; c += 1) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

export function homography(from: Corners, to: Corners): Homography | null {
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const { x, y } = from[i];
    const { x: u, y: v } = to[i];
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(a, b);
  return h ? [...h, 1] : null;
}

export function project(h: Homography, p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return {
    x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
    y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
  };
}

export function validCorners(c: Corners): boolean {
  let sign = 0;
  let area = 0;
  for (let i = 0; i < 4; i += 1) {
    const p = c[i];
    const q = c[(i + 1) % 4];
    const r = c[(i + 2) % 4];
    const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = Math.sign(cross);
    if (sign !== 0 && s !== sign) return false;
    sign = s;
    area += p.x * q.y - q.x * p.y;
  }
  return Math.abs(area) / 2 > 0.02;
}

/** Court lines in metres, for drawing. */
export function courtLines(): [Point, Point][] {
  const W = COURT_WIDTH;
  const L = COURT_LENGTH;
  const single = 0.46;
  const longService = 0.76;
  const short = 1.98;
  const line = (x1: number, y1: number, x2: number, y2: number): [Point, Point] => [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ];
  return [
    line(0, 0, W, 0),
    line(0, L, W, L),
    line(0, 0, 0, L),
    line(W, 0, W, L),
    line(single, 0, single, L),
    line(W - single, 0, W - single, L),
    line(0, longService, W, longService),
    line(0, L - longService, W, L - longService),
    line(0, NET_Y - short, W, NET_Y - short),
    line(0, NET_Y + short, W, NET_Y + short),
    line(W / 2, 0, W / 2, NET_Y - short),
    line(W / 2, NET_Y + short, W / 2, L),
  ];
}

/** Converts a court position into the player's own frame: x left-to-right facing the net, y 0 at the net to 6.7 at their baseline. */
export function ownFrame(p: Point, near: boolean): Point {
  if (near) return { x: p.x, y: NET_Y - p.y };
  return { x: COURT_WIDTH - p.x, y: p.y - NET_Y };
}
