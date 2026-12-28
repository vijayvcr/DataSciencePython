import type { Corners } from "./court";
import type { MatchFormat, PlayerId, Rules, Side } from "./scoring";

export type MatchSetup = {
  format: MatchFormat;
  rules: Rules;
  players: Partial<Record<PlayerId, string>>;
  firstServer: Side;
  homeStartsNear: boolean;
  corners: Corners;
  venue: string;
};

export type PointEvent = {
  /** Seconds into the recording when the point was awarded. */
  t: number;
  winner: Side;
  source: "auto" | "manual";
  confidence?: number;
};

export const SHOT_KINDS = ["overhead", "drive", "underarm", "net"] as const;
export type ShotKind = (typeof SHOT_KINDS)[number];

export type Hit = {
  t: number;
  player: PlayerId | null;
  kind: ShotKind | null;
  /** Position in the hitter's own frame. */
  x: number | null;
  y: number | null;
};

export type RallySpan = {
  start: number;
  end: number;
  hits: Hit[];
  /** Estimated winner from video cues. */
  guess: Side | null;
  confidence: number;
  reason: string;
};

export type PlayerStats = {
  player: PlayerId;
  tracked: number;
  distance: number;
  avgSpeed: number;
  topSpeed: number;
  front: number;
  mid: number;
  back: number;
  left: number;
  right: number;
  heatmap: number[];
  hits: number;
  shots: Record<ShotKind, number>;
  recovery: number | null;
  movement: number[];
};

export type PairStats = {
  side: Side;
  attack: number;
  defence: number;
  spacing: number;
  overlap: number;
};

export type Analysis = {
  version: 1;
  duration: number;
  sampleRate: number;
  frames: number;
  hasAudio: boolean;
  usedPose: boolean;
  players: PlayerStats[];
  pairs: PairStats[];
  rallies: RallySpan[];
  /** Compact tracks: [t, x, y] in court metres. */
  tracks: Partial<Record<PlayerId, [number, number, number][]>>;
};

export type Recording = {
  id: string;
  playedAt: string;
  durationSeconds: number;
  setup: MatchSetup;
  points: PointEvent[];
  analysis: Analysis;
};

export type RecordingSummary = {
  id: string;
  playedAt: string;
  durationSeconds: number;
  setup: MatchSetup;
  points: PointEvent[];
  rallyCount: number;
};

export const HEAT_COLS = 6;
export const HEAT_ROWS = 7;

export function playerName(setup: MatchSetup, id: PlayerId): string {
  return setup.players[id] || id;
}

export function teamName(setup: MatchSetup, side: Side): string {
  const first = playerName(setup, `${side}0`);
  return setup.format === "doubles" ? `${first} / ${playerName(setup, `${side}1`)}` : first;
}
