import {
  ENDING_SHOTS,
  ENDING_TYPES,
  type EndingShot,
  type EndingType,
  type MatchFormat,
  type NewMatchInput,
  type Side,
} from "./types";
import { isMatchComplete } from "./scoring";

const SHOTS = new Set<string>(ENDING_SHOTS);
const TYPES = new Set<string>(ENDING_TYPES);

export function cleanName(value: unknown): string {
  if (typeof value !== "string") throw new Error("Name is required");
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 40) throw new Error("Names must be 1 to 40 characters");
  return name;
}

function cleanText(value: unknown, max: number, field: string): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string") throw new Error(`${field} must be text`);
  const text = value.trim();
  if (text.length > max) throw new Error(`${field} is too long`);
  return text;
}

function asScore(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value)) throw new Error("Scores must be whole numbers");
  return value;
}

export function parseMatchInput(body: unknown): NewMatchInput {
  if (!body || typeof body !== "object") throw new Error("Match data is required");
  const raw = body as Record<string, unknown>;
  const format = raw.format;
  if (format !== "singles" && format !== "doubles") throw new Error("Format must be singles or doubles");

  const playedAt = typeof raw.playedAt === "string" ? raw.playedAt : "";
  const played = new Date(playedAt);
  if (!playedAt || Number.isNaN(played.getTime())) throw new Error("Match date is required");
  if (played.getTime() > Date.now() + 24 * 60 * 60 * 1000) throw new Error("Match date cannot be in the future");

  const opponentNames = Array.isArray(raw.opponentNames)
    ? raw.opponentNames.map((name) => cleanName(name))
    : [];
  const expectedOpponents = format === "doubles" ? 2 : 1;
  if (opponentNames.length !== expectedOpponents) {
    throw new Error(format === "doubles" ? "Doubles needs two opponents" : "Singles needs one opponent");
  }
  const unique = new Set(opponentNames.map((name) => name.toLowerCase()));
  if (unique.size !== opponentNames.length) throw new Error("Opponent names must be different");

  let partnerName: string | undefined;
  if (format === "doubles") {
    partnerName = cleanName(raw.partnerName);
    if (opponentNames.some((name) => name.toLowerCase() === partnerName!.toLowerCase())) {
      throw new Error("Partner cannot also be an opponent");
    }
  }

  if (!Array.isArray(raw.games) || raw.games.length < 2 || raw.games.length > 3) {
    throw new Error("A match needs two or three games");
  }
  const games = raw.games.map((game) => {
    if (!game || typeof game !== "object") throw new Error("Each game needs scores");
    const item = game as Record<string, unknown>;
    return { home: asScore(item.home), away: asScore(item.away) };
  });
  if (!isMatchComplete(games)) throw new Error("Game scores do not make a finished badminton match");

  const rallies = Array.isArray(raw.rallies) ? parseRallies(raw.rallies, games) : [];

  let durationMinutes: number | null = null;
  if (raw.durationMinutes != null && raw.durationMinutes !== "") {
    if (typeof raw.durationMinutes !== "number" || !Number.isInteger(raw.durationMinutes)) {
      throw new Error("Duration must be a whole number of minutes");
    }
    if (raw.durationMinutes < 1 || raw.durationMinutes > 240) {
      throw new Error("Duration must be between 1 and 240 minutes");
    }
    durationMinutes = raw.durationMinutes;
  }

  return {
    playedAt: played.toISOString(),
    format: format as MatchFormat,
    venue: cleanText(raw.venue, 80, "Venue"),
    notes: cleanText(raw.notes, 400, "Notes"),
    durationMinutes,
    partnerName,
    opponentNames,
    games,
    rallies,
  };
}

function parseRallies(
  raw: unknown[],
  games: { home: number; away: number }[],
): NonNullable<NewMatchInput["rallies"]> {
  if (raw.length > 200) throw new Error("Too many rallies");
  const rallies = raw.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Rally data is invalid");
    const rally = item as Record<string, unknown>;
    const gameNumber = rally.gameNumber;
    const rallyNumber = rally.rallyNumber;
    const winnerSide = rally.winnerSide;
    if (typeof gameNumber !== "number" || !Number.isInteger(gameNumber) || gameNumber < 1 || gameNumber > games.length) {
      throw new Error("Rally game number is invalid");
    }
    if (typeof rallyNumber !== "number" || !Number.isInteger(rallyNumber) || rallyNumber < 1 || rallyNumber > 80) {
      throw new Error("Rally number is invalid");
    }
    if (winnerSide !== "home" && winnerSide !== "away") throw new Error("Rally winner is invalid");
    const endingShot = rally.endingShot == null || rally.endingShot === "" ? null : rally.endingShot;
    const endingType = rally.endingType == null || rally.endingType === "" ? null : rally.endingType;
    if (endingShot != null && (typeof endingShot !== "string" || !SHOTS.has(endingShot))) {
      throw new Error("Unknown ending shot");
    }
    if (endingType != null && (typeof endingType !== "string" || !TYPES.has(endingType))) {
      throw new Error("Unknown ending type");
    }
    return {
      gameNumber,
      rallyNumber,
      winnerSide: winnerSide as Side,
      endingShot: endingShot as EndingShot | null,
      endingType: endingType as EndingType | null,
    };
  });

  for (let gameNumber = 1; gameNumber <= games.length; gameNumber += 1) {
    const gameRallies = rallies
      .filter((rally) => rally.gameNumber === gameNumber)
      .sort((a, b) => a.rallyNumber - b.rallyNumber);
    if (gameRallies.length === 0) continue;
    let home = 0;
    let away = 0;
    gameRallies.forEach((rally, i) => {
      if (rally.rallyNumber !== i + 1) throw new Error("Rallies must be numbered in order");
      if (rally.winnerSide === "home") home += 1;
      else away += 1;
    });
    if (home !== games[gameNumber - 1].home || away !== games[gameNumber - 1].away) {
      throw new Error("Rally winners do not match the game score");
    }
  }
  return rallies;
}
