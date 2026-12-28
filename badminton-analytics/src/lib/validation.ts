import { InputError } from "./auth";
import { validCorners, type Corners } from "./court";
import { HEAT_COLS, HEAT_ROWS, SHOT_KINDS, type Analysis, type MatchSetup, type PointEvent, type ShotKind } from "./model";
import { playersFor, type PlayerId, type Side } from "./scoring";

type Obj = Record<string, unknown>;

function obj(v: unknown, name: string): Obj {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new InputError(`${name} is invalid`);
  return v as Obj;
}
function arr(v: unknown, max: number, name: string): unknown[] {
  if (!Array.isArray(v) || v.length > max) throw new InputError(`${name} is invalid`);
  return v;
}
function num(v: unknown, name: string, min = -1e6, max = 1e6): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new InputError(`${name} is invalid`);
  return v;
}
function str(v: unknown, max: number, name: string): string {
  if (typeof v !== "string" || v.length > max) throw new InputError(`${name} is invalid`);
  return v.trim();
}
function side(v: unknown): Side {
  if (v !== "home" && v !== "away") throw new InputError("Side is invalid");
  return v;
}
function player(v: unknown): PlayerId {
  if (v !== "home0" && v !== "home1" && v !== "away0" && v !== "away1") throw new InputError("Player is invalid");
  return v;
}
function nums(v: unknown, max: number, name: string): number[] {
  return arr(v, max, name).map((n) => num(n, name));
}

export function parseSetup(v: unknown): MatchSetup {
  const s = obj(v, "Setup");
  if (s.format !== "singles" && s.format !== "doubles") throw new InputError("Format must be singles or doubles");
  if (s.rules !== 21 && s.rules !== 15) throw new InputError("Scoring must be 21 or 15 points");
  const rawPlayers = obj(s.players, "Players");
  const players: MatchSetup["players"] = {};
  for (const id of playersFor(s.format)) {
    const name = str(rawPlayers[id], 40, "Player name");
    if (!name) throw new InputError("Every player needs a name");
    players[id] = name;
  }
  const corners = arr(s.corners, 4, "Court corners").map((c) => {
    const p = obj(c, "Court corner");
    return { x: num(p.x, "Court corner", -0.5, 1.5), y: num(p.y, "Court corner", -0.5, 1.5) };
  });
  if (corners.length !== 4 || !validCorners(corners as Corners)) throw new InputError("Court corners are invalid");
  return {
    format: s.format,
    rules: s.rules,
    players,
    firstServer: side(s.firstServer),
    homeStartsNear: s.homeStartsNear !== false,
    corners: corners as Corners,
    venue: str(s.venue ?? "", 80, "Venue"),
  };
}

export function parsePoints(v: unknown): PointEvent[] {
  return arr(v, 200, "Points")
    .map((raw) => {
      const p = obj(raw, "Point");
      const event: PointEvent = {
        t: num(p.t, "Point time", 0, 20000),
        winner: side(p.winner),
        source: p.source === "auto" ? "auto" : "manual",
      };
      if (p.confidence != null) event.confidence = num(p.confidence, "Confidence", 0, 1);
      return event;
    })
    .sort((a, b) => a.t - b.t);
}

export function parseAnalysis(v: unknown): Analysis {
  const a = obj(v, "Analysis");
  const tracksIn = obj(a.tracks, "Tracks");
  const tracks: Analysis["tracks"] = {};
  for (const [key, value] of Object.entries(tracksIn)) {
    tracks[player(key)] = arr(value, 700, "Track").map((p) => {
      const [t, x, y] = nums(p, 3, "Track point");
      return [num(t, "t"), num(x, "x"), num(y, "y")];
    });
  }
  return {
    version: 1,
    duration: num(a.duration, "Duration", 0, 20000),
    sampleRate: num(a.sampleRate, "Sample rate", 0, 100),
    frames: num(a.frames, "Frames", 0, 100000),
    hasAudio: a.hasAudio === true,
    usedPose: a.usedPose === true,
    tracks,
    players: arr(a.players, 4, "Player stats").map((raw) => {
      const p = obj(raw, "Player stats");
      const shotsIn = obj(p.shots, "Shots");
      const shots = Object.fromEntries(SHOT_KINDS.map((k) => [k, num(shotsIn[k] ?? 0, "Shots", 0)])) as Record<ShotKind, number>;
      const heatmap = nums(p.heatmap, HEAT_COLS * HEAT_ROWS, "Heatmap");
      return {
        player: player(p.player),
        tracked: num(p.tracked, "Tracked"),
        distance: num(p.distance, "Distance"),
        avgSpeed: num(p.avgSpeed, "Speed"),
        topSpeed: num(p.topSpeed, "Speed"),
        front: num(p.front, "Zone"),
        mid: num(p.mid, "Zone"),
        back: num(p.back, "Zone"),
        left: num(p.left, "Zone"),
        right: num(p.right, "Zone"),
        heatmap,
        hits: num(p.hits, "Hits", 0),
        shots,
        recovery: p.recovery == null ? null : num(p.recovery, "Recovery"),
        movement: nums(p.movement, 100, "Movement"),
      };
    }),
    pairs: arr(a.pairs, 2, "Pairs").map((raw) => {
      const p = obj(raw, "Pair");
      return {
        side: side(p.side),
        attack: num(p.attack, "Attack"),
        defence: num(p.defence, "Defence"),
        spacing: num(p.spacing, "Spacing"),
        overlap: num(p.overlap, "Overlap"),
      };
    }),
    rallies: arr(a.rallies, 400, "Rallies").map((raw) => {
      const r = obj(raw, "Rally");
      return {
        start: num(r.start, "Rally start"),
        end: num(r.end, "Rally end"),
        guess: r.guess == null ? null : side(r.guess),
        confidence: num(r.confidence, "Confidence", 0, 1),
        reason: str(r.reason ?? "", 80, "Reason"),
        hits: arr(r.hits, 300, "Hits").map((hraw) => {
          const h = obj(hraw, "Hit");
          const kind = SHOT_KINDS.includes(h.kind as ShotKind) ? (h.kind as ShotKind) : null;
          return {
            t: num(h.t, "Hit time"),
            player: h.player == null ? null : player(h.player),
            kind,
            x: h.x == null ? null : num(h.x, "Hit x"),
            y: h.y == null ? null : num(h.y, "Hit y"),
          };
        }),
      };
    }),
  };
}
