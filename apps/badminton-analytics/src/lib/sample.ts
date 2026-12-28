import { clearSample, createMatch, countMatches, ensureSelf } from "./store";
import type { EndingShot, EndingType, NewMatchInput, Player, Side } from "./types";

const SHOTS: EndingShot[] = ["smash", "drop", "clear", "drive", "net", "lift", "serve", "block"];
const TYPES: EndingType[] = ["winner", "unforced_error", "forced_error", "ace", "service_fault"];

function daysAgo(days: number, hour = 18): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, 10, 0, 0);
  return date.toISOString();
}

function hash(seed: string): number {
  let value = 2166136261;
  for (const char of seed) {
    value ^= char.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function ralliesFor(games: { home: number; away: number }[], seed: string): NonNullable<NewMatchInput["rallies"]> {
  const rallies: NonNullable<NewMatchInput["rallies"]> = [];
  games.forEach((game, gameIndex) => {
    const winner: Side = game.home > game.away ? "home" : "away";
    const winners: Side[] = [];
    const homeBody = game.home - (winner === "home" ? 1 : 0);
    const awayBody = game.away - (winner === "away" ? 1 : 0);
    for (let i = 0; i < homeBody; i += 1) winners.push("home");
    for (let i = 0; i < awayBody; i += 1) winners.push("away");
    let state = hash(`${seed}-${gameIndex}`);
    for (let i = winners.length - 1; i > 0; i -= 1) {
      state = Math.imul(state ^ (state >>> 13), 1274126177) >>> 0;
      const j = state % (i + 1);
      [winners[i], winners[j]] = [winners[j], winners[i]];
    }
    winners.push(winner);
    winners.forEach((side, index) => {
      const shot = SHOTS[(state + index) % SHOTS.length];
      const type = TYPES[(state + index * 3) % TYPES.length];
      rallies.push({
        gameNumber: gameIndex + 1,
        rallyNumber: index + 1,
        winnerSide: side,
        endingShot: shot,
        endingType: type,
      });
    });
  });
  return rallies;
}

function recount(rallies: NonNullable<NewMatchInput["rallies"]>, games: { home: number; away: number }[]) {
  return games.every((game, index) => {
    const gameRallies = rallies.filter((rally) => rally.gameNumber === index + 1);
    const home = gameRallies.filter((rally) => rally.winnerSide === "home").length;
    const away = gameRallies.filter((rally) => rally.winnerSide === "away").length;
    return home === game.home && away === game.away;
  });
}

const SAMPLE_MATCHES: Omit<NewMatchInput, "playedAt" | "rallies">[] = [
  {
    format: "singles",
    venue: "Riverside Courts",
    notes: "Late errors on the backhand clear.",
    durationMinutes: 48,
    opponentNames: ["Jordan Hale"],
    games: [
      { home: 18, away: 21 },
      { home: 21, away: 16 },
      { home: 19, away: 21 },
    ],
  },
  {
    format: "singles",
    venue: "Riverside Courts",
    notes: "Won the net exchanges after the first game.",
    durationMinutes: 41,
    opponentNames: ["Priya Shah"],
    games: [
      { home: 21, away: 19 },
      { home: 17, away: 21 },
      { home: 21, away: 18 },
    ],
  },
  {
    format: "doubles",
    venue: "North Hall",
    notes: "Strong rotation with Sam.",
    durationMinutes: 52,
    partnerName: "Sam Okonkwo",
    opponentNames: ["Marcus Chen", "Elena Rossi"],
    games: [
      { home: 21, away: 14 },
      { home: 21, away: 18 },
    ],
  },
  {
    format: "singles",
    venue: "Club 12",
    notes: "Jordan punished short serves.",
    durationMinutes: 36,
    opponentNames: ["Jordan Hale"],
    games: [
      { home: 15, away: 21 },
      { home: 19, away: 21 },
    ],
  },
  {
    format: "singles",
    venue: "Club 12",
    notes: "Clean finishing on the smash.",
    durationMinutes: 33,
    opponentNames: ["Marcus Chen"],
    games: [
      { home: 21, away: 12 },
      { home: 21, away: 17 },
    ],
  },
  {
    format: "doubles",
    venue: "North Hall",
    notes: "Lost the middle of both games.",
    durationMinutes: 44,
    partnerName: "Priya Shah",
    opponentNames: ["Jordan Hale", "Elena Rossi"],
    games: [
      { home: 16, away: 21 },
      { home: 22, away: 20 },
      { home: 18, away: 21 },
    ],
  },
  {
    format: "singles",
    venue: "Riverside Courts",
    notes: "Saved two game points in the second.",
    durationMinutes: 55,
    opponentNames: ["Elena Rossi"],
    games: [
      { home: 21, away: 23 },
      { home: 24, away: 22 },
      { home: 21, away: 19 },
    ],
  },
  {
    format: "singles",
    venue: "Club 12",
    notes: "Priya controlled the pace.",
    durationMinutes: 39,
    opponentNames: ["Priya Shah"],
    games: [
      { home: 21, away: 17 },
      { home: 14, away: 21 },
      { home: 16, away: 21 },
    ],
  },
  {
    format: "doubles",
    venue: "North Hall",
    notes: "Closed out a tight second game.",
    durationMinutes: 47,
    partnerName: "Sam Okonkwo",
    opponentNames: ["Priya Shah", "Marcus Chen"],
    games: [
      { home: 21, away: 18 },
      { home: 23, away: 21 },
    ],
  },
  {
    format: "singles",
    venue: "Riverside Courts",
    notes: "Best serving night of the month.",
    durationMinutes: 29,
    opponentNames: ["Marcus Chen"],
    games: [
      { home: 21, away: 11 },
      { home: 21, away: 15 },
    ],
  },
  {
    format: "singles",
    venue: "Club 12",
    notes: "Jordan took the long rallies.",
    durationMinutes: 51,
    opponentNames: ["Jordan Hale"],
    games: [
      { home: 19, away: 21 },
      { home: 21, away: 19 },
      { home: 17, away: 21 },
    ],
  },
  {
    format: "singles",
    venue: "Riverside Courts",
    notes: "Came back after dropping the opener.",
    durationMinutes: 46,
    opponentNames: ["Elena Rossi"],
    games: [
      { home: 18, away: 21 },
      { home: 21, away: 14 },
      { home: 21, away: 16 },
    ],
  },
];

const seedLocks = globalThis as unknown as { shuttlewiseSeeds?: Map<string, Promise<Player>> };

export async function seedSampleIfEmpty(owner: string, displayName: string): Promise<Player> {
  seedLocks.shuttlewiseSeeds ??= new Map();
  const pending = seedLocks.shuttlewiseSeeds.get(owner);
  if (pending) return pending;
  const work = seed(owner, displayName).finally(() => {
    seedLocks.shuttlewiseSeeds?.delete(owner);
  });
  seedLocks.shuttlewiseSeeds.set(owner, work);
  return work;
}

async function seed(owner: string, displayName: string): Promise<Player> {
  const self = await ensureSelf(owner, displayName);
  if ((await countMatches(owner)) > 0) return self;
  const offsets = [2, 5, 8, 12, 16, 20, 24, 28, 33, 38, 44, 51];
  for (const [index, match] of SAMPLE_MATCHES.entries()) {
    const games = match.games;
    const rallies = ralliesFor(games, `${owner}-${index}`);
    if (!recount(rallies, games)) {
      await clearSample(owner);
      throw new Error("Sample rally generation failed");
    }
    await createMatch(
      owner,
      self,
      {
        ...match,
        playedAt: daysAgo(offsets[index] ?? index + 1, 17 + (index % 3)),
        rallies,
      },
      true,
    );
  }
  return self;
}
