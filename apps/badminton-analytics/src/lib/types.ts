export type MatchFormat = "singles" | "doubles";
export type Side = "home" | "away";

export const ENDING_SHOTS = [
  "smash",
  "drop",
  "clear",
  "drive",
  "net",
  "lift",
  "serve",
  "block",
] as const;

export const ENDING_TYPES = [
  "winner",
  "unforced_error",
  "forced_error",
  "ace",
  "service_fault",
] as const;

export type EndingShot = (typeof ENDING_SHOTS)[number];
export type EndingType = (typeof ENDING_TYPES)[number];

export type Player = {
  id: string;
  name: string;
  isSelf: boolean;
};

export type GameScore = {
  gameNumber: number;
  home: number;
  away: number;
};

export type Rally = {
  gameNumber: number;
  rallyNumber: number;
  winnerSide: Side;
  endingShot: EndingShot | null;
  endingType: EndingType | null;
};

export type MatchSummary = {
  id: string;
  playedAt: string;
  format: MatchFormat;
  venue: string;
  notes: string;
  durationMinutes: number | null;
  isSample: boolean;
  homePlayers: Player[];
  awayPlayers: Player[];
  games: GameScore[];
  homeGames: number;
  awayGames: number;
  result: "win" | "loss";
};

export type MatchDetail = MatchSummary & {
  rallies: Rally[];
};

export type NewMatchInput = {
  playedAt: string;
  format: MatchFormat;
  venue?: string;
  notes?: string;
  durationMinutes?: number | null;
  partnerName?: string;
  opponentNames: string[];
  games: { home: number; away: number }[];
  rallies?: {
    gameNumber: number;
    rallyNumber: number;
    winnerSide: Side;
    endingShot?: EndingShot | null;
    endingType?: EndingType | null;
  }[];
};

export type Overview = {
  viewerName: string;
  simulated: boolean;
  hasSample: boolean;
  totals: {
    matches: number;
    wins: number;
    losses: number;
    winRate: number;
    gamesWon: number;
    gamesLost: number;
    pointsFor: number;
    pointsAgainst: number;
    pointDiff: number;
    avgPointsFor: number;
    closeGames: number;
    closeGameWinRate: number;
    streak: { kind: "win" | "loss" | "none"; count: number };
    singlesWinRate: number | null;
    doublesWinRate: number | null;
  };
  form: { id: string; result: "win" | "loss"; label: string }[];
  trend: { date: string; wins: number; losses: number; winRate: number }[];
  headToHead: {
    playerId: string;
    name: string;
    played: number;
    wins: number;
    losses: number;
    winRate: number;
    pointDiff: number;
  }[];
  shots: {
    shot: string;
    winners: number;
    errors: number;
  }[];
  endings: { type: string; count: number; forHome: boolean }[];
  recent: MatchSummary[];
};
