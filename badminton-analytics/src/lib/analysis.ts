import { groupHits } from "./audio";
import { COURT_LENGTH, COURT_WIDTH, NET_Y, ownFrame, type Point } from "./court";
import {
  HEAT_COLS,
  HEAT_ROWS,
  type Analysis,
  type Hit,
  type MatchSetup,
  type PairStats,
  type PlayerStats,
  type PointEvent,
  type RallySpan,
  type ShotKind,
} from "./model";
import { isNear, otherSide, playersFor, replayScore, sideOf, type PlayerId, type Side } from "./scoring";
import type { FrameSample, PoseFeatures, TrackedPlayer } from "./tracking";

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Returns a lookup for which end the home side occupies at a given time. */
export function endLookup(setup: MatchSetup, points: PointEvent[]): (t: number) => boolean {
  const changes: { t: number; homeNear: boolean }[] = [];
  const winners: Side[] = [];
  for (const point of points) {
    winners.push(point.winner);
    const state = replayScore(setup, winners);
    if (!state.winner) changes.push({ t: point.t, homeNear: state.homeNear });
  }
  return (t) => {
    let homeNear = setup.homeStartsNear;
    for (const change of changes) {
      if (change.t > t) break;
      homeNear = change.homeNear;
    }
    return homeNear;
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

/** Activity of the players at each frame, from their movement speed. */
export function activitySeries(frames: FrameSample[]): number[] {
  const last = new Map<PlayerId, { t: number; p: Point }>();
  return frames.map((frame) => {
    let total = 0;
    let count = 0;
    for (const player of frame.players) {
      const prev = last.get(player.player);
      if (prev && frame.t - prev.t > 0 && frame.t - prev.t < 2.5) {
        total += Math.min(8, Math.hypot(player.court.x - prev.p.x, player.court.y - prev.p.y) / (frame.t - prev.t));
        count += 1;
      }
      last.set(player.player, { t: frame.t, p: player.court });
    }
    return count > 0 ? total / count : frame.motion * 20;
  });
}

export function segmentByMotion(frames: FrameSample[]): { start: number; end: number }[] {
  if (frames.length < 4) return [];
  const activity = activitySeries(frames);
  const smooth = activity.map((_, i) => {
    const window = activity.slice(Math.max(0, i - 2), i + 3);
    return window.reduce((a, b) => a + b, 0) / window.length;
  });
  const low = percentile(smooth, 0.2);
  const high = percentile(smooth, 0.85);
  if (high - low < 0.3) return [];
  const threshold = low + (high - low) * 0.4;
  const spans: { start: number; end: number }[] = [];
  let start: number | null = null;
  frames.forEach((frame, i) => {
    if (smooth[i] > threshold && start === null) start = frame.t;
    if (smooth[i] <= threshold && start !== null) {
      spans.push({ start, end: frame.t });
      start = null;
    }
  });
  if (start !== null) spans.push({ start, end: frames[frames.length - 1].t });
  const merged: { start: number; end: number }[] = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (prev && span.start - prev.end < 2.5) prev.end = span.end;
    else merged.push({ ...span });
  }
  return merged.filter((s) => s.end - s.start >= 1.5);
}

function frameNear(frames: FrameSample[], t: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(frames[lo - 1].t - t) < Math.abs(frames[lo].t - t)) return lo - 1;
  return lo;
}

function wristMotion(a: PoseFeatures, b: PoseFeatures): number {
  return Math.max(
    Math.hypot(a.leftWrist.x - b.leftWrist.x, a.leftWrist.y - b.leftWrist.y),
    Math.hypot(a.rightWrist.x - b.rightWrist.x, a.rightWrist.y - b.rightWrist.y),
  );
}

export function classifyShot(pose: PoseFeatures | undefined, own: Point): ShotKind {
  if (own.y < 2.2) return "net";
  if (!pose) return own.y > 4.6 ? "overhead" : "drive";
  if (pose.wristAboveHead > -0.15) return "overhead";
  if (pose.wristAboveHip < 0.35) return "underarm";
  return "drive";
}

function poseAround(frames: FrameSample[], i: number, id: PlayerId, t: number): { now: PoseFeatures; before?: PoseFeatures } | null {
  let found = -1;
  let now: PoseFeatures | undefined;
  for (let k = Math.max(0, i - 3); k <= Math.min(frames.length - 1, i + 3); k += 1) {
    const pose = frames[k].players.find((p) => p.player === id)?.pose;
    if (!pose || Math.abs(frames[k].t - t) > 1.5) continue;
    if (found < 0 || Math.abs(frames[k].t - t) < Math.abs(frames[found].t - t)) {
      found = k;
      now = pose;
    }
  }
  if (!now) return null;
  for (let k = found - 1; k >= Math.max(0, found - 3); k -= 1) {
    const before = frames[k].players.find((p) => p.player === id)?.pose;
    if (before && frames[found].t - frames[k].t < 2.5) return { now, before };
  }
  return { now };
}

/** Picks the player most likely to have hit the shuttle at time t. */
export function attributeHit(
  frames: FrameSample[],
  t: number,
  homeNear: boolean,
  previous: PlayerId | null,
): Hit {
  const i = frameNear(frames, t);
  const frame = frames[i];
  if (!frame || Math.abs(frame.t - t) > 1.5) return { t: round(t), player: null, kind: null, x: null, y: null };
  const before = frames[Math.max(0, i - 1)];
  let best: TrackedPlayer | null = null;
  let bestPose: PoseFeatures | undefined;
  let bestScore = -Infinity;
  for (const player of frame.players) {
    const prev = before.players.find((p) => p.player === player.player);
    const pose = poseAround(frames, i, player.player, t);
    let score = 0;
    if (pose?.before) score += wristMotion(pose.before, pose.now) * 2;
    if (prev && frame.t > before.t) {
      score += Math.min(6, Math.hypot(player.court.x - prev.court.x, player.court.y - prev.court.y) / (frame.t - before.t)) * 0.3;
    }
    if (pose && pose.now.wristAboveHead > 0) score += 0.5;
    if (previous) score += sideOf(previous) === sideOf(player.player) ? -1.5 : 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = player;
      bestPose = pose?.now;
    }
  }
  if (!best) return { t: round(t), player: null, kind: null, x: null, y: null };
  const own = ownFrame(best.court, isNear(best.player, homeNear));
  return {
    t: round(t),
    player: best.player,
    kind: classifyShot(bestPose, own),
    x: round(own.x),
    y: round(own.y),
  };
}

/** Finds swing peaks from pose when there is no usable audio. */
export function swingHits(frames: FrameSample[], start: number, end: number): number[] {
  const hits: number[] = [];
  const lastPose = new Map<PlayerId, { t: number; pose: PoseFeatures }>();
  for (const frame of frames) {
    if (frame.t < start || frame.t > end) continue;
    let peak = 0;
    for (const player of frame.players) {
      if (!player.pose) continue;
      const prev = lastPose.get(player.player);
      if (prev && frame.t - prev.t < 2.5) peak = Math.max(peak, wristMotion(prev.pose, player.pose));
      lastPose.set(player.player, { t: frame.t, pose: player.pose });
    }
    if (peak > 0.9 && (hits.length === 0 || frame.t - hits[hits.length - 1] > 0.6)) hits.push(frame.t);
  }
  return hits;
}

/**
 * Estimates who won a rally.
 * Strongest cue: the side that serves the following rally, since the rally winner serves next.
 * Otherwise falls back to where the shuttle was last seen, then to the last hitter.
 */
export function guessWinner(
  frames: FrameSample[],
  rally: { start: number; end: number; hits: Hit[] },
  next: { start: number; hits: Hit[] } | null,
  homeNear: boolean,
  toCourt?: (p: Point) => Point,
): { guess: Side | null; confidence: number; reason: string } {
  const firstNext = next?.hits.find((h) => h.player);
  if (next && firstNext?.player && firstNext.t - next.start < 1.5) {
    return { guess: sideOf(firstNext.player), confidence: 0.6, reason: "Served the next rally" };
  }

  const lastHit = [...rally.hits].reverse().find((h) => h.player);
  if (toCourt) {
    const seen = frames.filter((f) => f.shuttle && f.t >= rally.end - 1.5 && f.t <= rally.end + 0.5);
    const landing = seen[seen.length - 1];
    if (landing?.shuttle && seen.length >= 2) {
      const p = toCourt(landing.shuttle);
      const inside = p.x >= 0 && p.x <= COURT_WIDTH && p.y >= 0 && p.y <= COURT_LENGTH;
      const landingNear = p.y < NET_Y;
      const landingSide: Side = landingNear === homeNear ? "home" : "away";
      if (inside) return { guess: otherSide(landingSide), confidence: 0.45, reason: "Shuttle landed in the other court" };
      if (lastHit?.player) return { guess: otherSide(sideOf(lastHit.player)), confidence: 0.35, reason: "Shuttle landed out" };
    }
  }
  if (lastHit?.player) {
    const hitter = sideOf(lastHit.player);
    if (lastHit.kind === "overhead") return { guess: hitter, confidence: 0.3, reason: "Finished with an overhead shot" };
    return { guess: otherSide(hitter), confidence: 0.25, reason: "Last shot was a defensive one" };
  }
  return { guess: null, confidence: 0, reason: "Not enough video evidence" };
}

export function buildRallies(
  frames: FrameSample[],
  audioHits: number[],
  points: PointEvent[],
  homeNearAt: (t: number) => boolean,
  toCourt?: (p: Point) => Point,
): RallySpan[] {
  const audioGroups = groupHits(audioHits);
  const motion = segmentByMotion(frames);
  let spans: { start: number; end: number; times: number[] }[];
  if (audioGroups.length > 0 && audioGroups.length >= motion.length / 2) {
    spans = audioGroups.map((g) => ({ start: g.start, end: g.end, times: g.hits }));
  } else {
    spans = motion.map((m) => {
      const inside = audioHits.filter((h) => h >= m.start && h <= m.end);
      return { ...m, times: inside.length > 0 ? inside : swingHits(frames, m.start, m.end) };
    });
  }

  // A rally cannot run across a scored point, so split any span that does.
  for (const point of points) {
    spans = spans.flatMap((s) => {
      if (point.t <= s.start + 1 || point.t >= s.end - 1) return [s];
      const cut = point.t - 0.5;
      return [
        { start: s.start, end: cut, times: s.times.filter((t) => t <= cut) },
        { start: point.t + 0.5, end: s.end, times: s.times.filter((t) => t > point.t + 0.5) },
      ];
    });
  }

  // Make sure every scored point has a rally window, even when detection missed it.
  let previousEnd = 0;
  for (const point of points) {
    const covered = spans.some((s) => s.start >= previousEnd - 0.01 && s.start < point.t && point.t - s.end < 8);
    if (!covered) {
      const end = Math.max(previousEnd + 0.5, point.t - 0.5);
      const start = Math.max(previousEnd, end - 7.5);
      spans = spans.flatMap((s) => {
        if (s.end <= start || s.start >= end) return [s];
        if (s.start < start - 1) return [{ start: s.start, end: start, times: s.times.filter((t) => t <= start) }];
        return [];
      });
      const inside = audioHits.filter((h) => h >= start && h <= end);
      spans.push({ start, end, times: inside.length > 0 ? inside : swingHits(frames, start, end) });
    }
    previousEnd = point.t;
  }
  spans.sort((a, b) => a.start - b.start);

  const withHits = spans.slice(0, 400).map((span) => {
    const homeNear = homeNearAt(span.start);
    let previous: PlayerId | null = null;
    const hits = span.times.slice(0, 300).map((t) => {
      const hit = attributeHit(frames, t, homeNear, previous);
      if (hit.player) previous = hit.player;
      return hit;
    });
    return { start: round(span.start), end: round(span.end), hits };
  });

  return withHits.map((rally, i) => {
    const next = withHits[i + 1] ?? null;
    const sameEnds = next && homeNearAt(next.start) === homeNearAt(rally.start);
    const guess = guessWinner(frames, rally, sameEnds ? next : null, homeNearAt(rally.start), toCourt);
    return { ...rally, ...guess };
  });
}

function smoothTrack(track: [number, number, number][]): [number, number, number][] {
  return track.map((p, i) => {
    const window = track.slice(Math.max(0, i - 1), i + 2).filter((q) => Math.abs(q[0] - p[0]) < 2.5);
    return [p[0], median(window.map((q) => q[1])), median(window.map((q) => q[2]))];
  });
}

function inRally(rallies: RallySpan[], t: number): RallySpan | undefined {
  return rallies.find((r) => t >= r.start && t <= r.end);
}

export function analyzeFrames(input: {
  setup: MatchSetup;
  frames: FrameSample[];
  audioHits: number[];
  hasAudio: boolean;
  points: PointEvent[];
  duration: number;
  toCourt?: (p: Point) => Point;
}): Analysis {
  const { setup, frames, points, duration } = input;
  const homeNearAt = endLookup(setup, points);
  const rallies = buildRallies(frames, input.audioHits, points, homeNearAt, input.toCourt);
  const ids = playersFor(setup.format);
  const sampleRate = frames.length > 1 ? (frames.length - 1) / Math.max(0.001, frames[frames.length - 1].t - frames[0].t) : 0;
  const bucket = Math.max(10, Math.ceil(duration / 12));
  const buckets = Math.max(1, Math.ceil(duration / bucket));

  const tracks: Analysis["tracks"] = {};
  const players: PlayerStats[] = ids.map((id) => {
    const raw = frames.flatMap((f) => {
      const p = f.players.find((q) => q.player === id);
      return p ? [[f.t, p.court.x, p.court.y] as [number, number, number]] : [];
    });
    const track = smoothTrack(raw);
    const step = Math.max(1, Math.ceil(track.length / 600));
    tracks[id] = track.filter((_, i) => i % step === 0).map(([t, x, y]) => [round(t), round(x), round(y)]);

    const heatmap = new Array<number>(HEAT_COLS * HEAT_ROWS).fill(0);
    let front = 0;
    let mid = 0;
    let back = 0;
    let left = 0;
    let right = 0;
    let distance = 0;
    let moving = 0;
    const speeds: number[] = [];
    const movement = new Array<number>(buckets).fill(0);
    const active = rallies.length > 0 ? track.filter((p) => inRally(rallies, p[0])) : track;
    const sample = active.length >= 5 ? active : track;

    for (const [t, x, y] of sample) {
      const own = ownFrame({ x, y }, isNear(id, homeNearAt(t)));
      const col = clamp(Math.floor((own.x / COURT_WIDTH) * HEAT_COLS), 0, HEAT_COLS - 1);
      const row = clamp(Math.floor((own.y / NET_Y) * HEAT_ROWS), 0, HEAT_ROWS - 1);
      heatmap[row * HEAT_COLS + col] += 1;
      if (own.y < 2.4) front += 1;
      else if (own.y < 4.6) mid += 1;
      else back += 1;
      if (own.x < COURT_WIDTH / 2) left += 1;
      else right += 1;
    }

    for (let i = 1; i < track.length; i += 1) {
      const [t0, x0, y0] = track[i - 1];
      const [t1, x1, y1] = track[i];
      const dt = t1 - t0;
      if (dt <= 0 || dt > 2.5) continue;
      const d = Math.hypot(x1 - x0, y1 - y0);
      const speed = d / dt;
      if (speed > 8) continue;
      distance += d;
      moving += dt;
      speeds.push(speed);
      movement[clamp(Math.floor(t1 / bucket), 0, buckets - 1)] += d;
    }

    const hits = rallies.flatMap((r) => r.hits).filter((h) => h.player === id);
    const shots: Record<ShotKind, number> = { overhead: 0, drive: 0, underarm: 0, net: 0 };
    for (const h of hits) if (h.kind) shots[h.kind] += 1;

    // Recovery: how far the player is from base one second after hitting.
    const recoveries: number[] = [];
    for (const h of hits) {
      const after = track.find((p) => p[0] >= h.t + 1);
      if (!after || after[0] > h.t + 2.5) continue;
      const own = ownFrame({ x: after[1], y: after[2] }, isNear(id, homeNearAt(after[0])));
      const base = setup.format === "singles" ? { x: COURT_WIDTH / 2, y: 3.4 } : { x: own.x < COURT_WIDTH / 2 ? 1.8 : 4.3, y: 3.4 };
      recoveries.push(Math.hypot(own.x - base.x, own.y - base.y));
    }

    const n = Math.max(1, sample.length);
    const peak = Math.max(1, ...heatmap);
    return {
      player: id,
      tracked: round(frames.length ? raw.length / frames.length : 0),
      distance: round(distance, 1),
      avgSpeed: round(moving ? distance / moving : 0),
      topSpeed: round(percentile(speeds, 0.95)),
      front: round(front / n),
      mid: round(mid / n),
      back: round(back / n),
      left: round(left / n),
      right: round(right / n),
      heatmap: heatmap.map((v) => round(v / peak)),
      hits: hits.length,
      shots,
      recovery: recoveries.length ? round(recoveries.reduce((a, b) => a + b, 0) / recoveries.length) : null,
      movement: movement.map((v) => round(v, 1)),
    };
  });

  const pairs: PairStats[] = [];
  if (setup.format === "doubles") {
    for (const side of ["home", "away"] as Side[]) {
      let attack = 0;
      let defence = 0;
      let spacing = 0;
      let count = 0;
      for (const frame of frames) {
        if (rallies.length > 0 && !inRally(rallies, frame.t)) continue;
        const a = frame.players.find((p) => p.player === `${side}0`);
        const b = frame.players.find((p) => p.player === `${side}1`);
        if (!a || !b) continue;
        const dx = Math.abs(a.court.x - b.court.x);
        const dy = Math.abs(a.court.y - b.court.y);
        if (dy > dx) attack += 1;
        else defence += 1;
        spacing += Math.hypot(dx, dy);
        count += 1;
      }
      const ha = players.find((p) => p.player === `${side}0`)!.heatmap;
      const hb = players.find((p) => p.player === `${side}1`)!.heatmap;
      const shared = ha.reduce((s, v, i) => s + Math.min(v, hb[i]), 0);
      const total = ha.reduce((s, v, i) => s + Math.max(v, hb[i]), 0);
      pairs.push({
        side,
        attack: round(count ? attack / count : 0),
        defence: round(count ? defence / count : 0),
        spacing: round(count ? spacing / count : 0),
        overlap: round(total ? shared / total : 0),
      });
    }
  }

  return {
    version: 1,
    duration: round(duration),
    sampleRate: round(sampleRate, 1),
    frames: frames.length,
    hasAudio: input.hasAudio,
    usedPose: frames.some((f) => f.players.some((p) => p.pose)),
    players,
    pairs,
    rallies,
    tracks,
  };
}

export type LinkedRally = {
  rally: RallySpan;
  point: PointEvent | null;
  pointIndex: number | null;
};

/** Pairs each scored point with the rally that ended just before it. */
export function linkRallies(rallies: RallySpan[], points: PointEvent[]): LinkedRally[] {
  const linked: LinkedRally[] = rallies.map((rally) => ({ rally, point: null, pointIndex: null }));
  points.forEach((point, pointIndex) => {
    let best = -1;
    const floor = pointIndex > 0 ? points[pointIndex - 1].t : -Infinity;
    for (let i = 0; i < linked.length; i += 1) {
      const r = linked[i].rally;
      if (linked[i].point || r.start > point.t || r.end <= floor) continue;
      if (point.t - r.end > 10) continue;
      if (best < 0 || Math.abs(point.t - r.end) < Math.abs(point.t - linked[best].rally.end)) best = i;
    }
    if (best >= 0) linked[best] = { rally: linked[best].rally, point, pointIndex };
  });
  return linked;
}
