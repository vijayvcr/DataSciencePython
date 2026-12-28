import { COURT_LENGTH, COURT_WIDTH, NET_Y, type Point } from "./court";
import { isNear, playersFor, type MatchFormat, type PlayerId } from "./scoring";

export type Box = { x: number; y: number; w: number; h: number };

export type PoseFeatures = {
  /** Wrist positions relative to the torso, in torso lengths. */
  leftWrist: Point;
  rightWrist: Point;
  /** Height of the highest wrist above the head, in torso lengths. */
  wristAboveHead: number;
  wristAboveHip: number;
  kneeBend: number;
};

export type Detection = {
  box: Box;
  score: number;
  court: Point;
  color: number[];
};

export type TrackedPlayer = {
  player: PlayerId;
  box: Box;
  court: Point;
  pose?: PoseFeatures;
};

export type FrameSample = {
  t: number;
  players: TrackedPlayer[];
  motion: number;
  shuttle?: Point | null;
};

type Track = {
  court: Point;
  t: number;
  color: number[];
};

export function onCourt(p: Point, margin = 1.2): boolean {
  return p.x > -margin && p.x < COURT_WIDTH + margin && p.y > -margin && p.y < COURT_LENGTH + margin;
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function colorDistance(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
  return sum / 2;
}

export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export function dedupe(detections: Detection[]): Detection[] {
  const kept: Detection[] = [];
  for (const d of [...detections].sort((a, b) => b.score - a.score)) {
    if (kept.every((k) => iou(k.box, d.box) < 0.45)) kept.push(d);
  }
  return kept;
}

/** Assigns person detections to the match's players using court half, motion and shirt colour. */
export class PlayerTracker {
  private tracks = new Map<PlayerId, Track>();
  private lastHomeNear: boolean | null = null;
  /** How long each spot on the court has been occupied without movement. */
  private occupancy: { p: Point; since: number; seen: number }[] = [];

  constructor(private format: MatchFormat) {}

  update(t: number, detections: Detection[], homeNear: boolean): TrackedPlayer[] {
    if (this.lastHomeNear !== null && this.lastHomeNear !== homeNear) {
      for (const track of this.tracks.values()) {
        track.court = { x: COURT_WIDTH - track.court.x, y: COURT_LENGTH - track.court.y };
        track.t = -Infinity;
      }
    }
    this.lastHomeNear = homeNear;

    const candidates = dedupe(detections).filter((d) => onCourt(d.court));
    this.occupancy = this.occupancy.filter((o) => t - o.seen < 3);
    for (const d of candidates) {
      const spot = this.occupancy.find((o) => dist(o.p, d.court) < 0.45);
      if (spot) spot.seen = t;
      else this.occupancy.push({ p: d.court, since: t, seen: t });
    }
    const result: TrackedPlayer[] = [];
    for (const near of [true, false]) {
      const ids = playersFor(this.format).filter((id) => isNear(id, homeNear) === near);
      const pool = candidates.filter((d) => (d.court.y < NET_Y) === near);
      for (const [id, d] of this.assign(t, ids, pool)) {
        const prev = this.tracks.get(id);
        const color =
          prev && prev.color.length === d.color.length
            ? prev.color.map((v, i) => v * 0.9 + d.color[i] * 0.1)
            : d.color;
        this.tracks.set(id, { court: d.court, t, color });
        result.push({ player: id, box: d.box, court: d.court });
      }
    }
    return result;
  }

  private cost(t: number, id: PlayerId, d: Detection, index: number): number {
    const track = this.tracks.get(id);
    // Spectators and officials usually stand off the court.
    const outside = Math.max(0, -d.court.x, d.court.x - COURT_WIDTH, -d.court.y, d.court.y - COURT_LENGTH) * 2;
    // People who stand still for a long time are usually officials or spectators.
    const spot = this.occupancy.find((o) => dist(o.p, d.court) < 0.45);
    const still = spot ? Math.min(4, Math.max(0, t - spot.since - 6) * 0.5) : 0;
    return outside + still + this.matchCost(t, track, d, index);
  }

  private matchCost(t: number, track: Track | undefined, d: Detection, index: number): number {
    if (!track) {
      // First sighting: player 0 is the one nearer their own right-hand service court.
      const near = d.court.y < NET_Y;
      const ownX = near ? d.court.x : COURT_WIDTH - d.court.x;
      return (index === 0 ? COURT_WIDTH - ownX : ownX) * 0.3 + (1 - d.score) * 2;
    }
    const gap = t - track.t;
    const spatial = Number.isFinite(gap) && gap < 3 ? dist(track.court, d.court) : 2;
    return spatial + colorDistance(track.color, d.color) * 4 + (1 - d.score);
  }

  private assign(t: number, ids: PlayerId[], pool: Detection[]): [PlayerId, Detection][] {
    if (pool.length === 0) return [];
    if (ids.length === 1) {
      const best = pool.reduce((a, b) => (this.cost(t, ids[0], b, 0) < this.cost(t, ids[0], a, 0) ? b : a));
      return [[ids[0], best]];
    }
    if (pool.length === 1) {
      const d = pool[0];
      const id = this.cost(t, ids[0], d, 0) <= this.cost(t, ids[1], d, 1) ? ids[0] : ids[1];
      return [[id, d]];
    }
    let bestCost = Infinity;
    let best: [PlayerId, Detection][] = [];
    for (let i = 0; i < pool.length; i += 1) {
      for (let j = 0; j < pool.length; j += 1) {
        if (i === j) continue;
        const c = this.cost(t, ids[0], pool[i], 0) + this.cost(t, ids[1], pool[j], 1);
        if (c < bestCost) {
          bestCost = c;
          best = [
            [ids[0], pool[i]],
            [ids[1], pool[j]],
          ];
        }
      }
    }
    return best;
  }
}
