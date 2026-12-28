import { randomUUID } from "node:crypto";
import { sql, withTransaction, type QueryFn } from "./db";
import type {
  GameScore,
  MatchDetail,
  MatchFormat,
  MatchSummary,
  NewMatchInput,
  Player,
  Rally,
} from "./types";
import { matchWinner } from "./scoring";

type PlayerRow = { id: string; name: string; is_self: boolean };
type MatchRow = {
  id: string;
  played_at: string | Date;
  format: MatchFormat;
  venue: string;
  notes: string;
  duration_minutes: number | null;
  is_sample: boolean;
};
type MatchPlayerRow = {
  match_id: string;
  player_id: string;
  name: string;
  is_self: boolean;
  side: "home" | "away";
  slot: number;
};
type GameRow = { match_id: string; game_number: number; home_score: number; away_score: number };
type RallyRow = {
  match_id: string;
  game_number: number;
  rally_number: number;
  winner_side: "home" | "away";
  ending_shot: Rally["endingShot"];
  ending_type: Rally["endingType"];
};

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toPlayer(row: { player_id?: string; id?: string; name: string; is_self: boolean }): Player {
  return { id: row.player_id ?? row.id ?? "", name: row.name, isSelf: row.is_self };
}

export async function listPlayers(owner: string): Promise<Player[]> {
  const rows = await sql<PlayerRow>(
    "select id, name, is_self from players where owner = $1 order by is_self desc, name asc",
    [owner],
  );
  return rows.map((row) => toPlayer(row));
}

export async function ensureSelf(owner: string, displayName: string): Promise<Player> {
  const existing = await sql<PlayerRow>(
    "select id, name, is_self from players where owner = $1 and is_self = true",
    [owner],
  );
  if (existing[0]) return toPlayer(existing[0]);
  const id = randomUUID();
  try {
    await sql(
      "insert into players (id, owner, name, is_self) values ($1, $2, $3, true)",
      [id, owner, displayName],
    );
    return { id, name: displayName, isSelf: true };
  } catch {
    const again = await sql<PlayerRow>(
      "select id, name, is_self from players where owner = $1 and is_self = true",
      [owner],
    );
    if (again[0]) return toPlayer(again[0]);
    throw new Error("Could not create player");
  }
}

async function findOrCreatePlayer(query: QueryFn, owner: string, name: string): Promise<Player> {
  const rows = await query<PlayerRow>(
    "select id, name, is_self from players where owner = $1 and lower(name) = lower($2) and is_self = false",
    [owner, name],
  );
  if (rows[0]) return toPlayer(rows[0]);
  const id = randomUUID();
  await query("insert into players (id, owner, name, is_self) values ($1, $2, $3, false)", [id, owner, name]);
  return { id, name, isSelf: false };
}

function summarize(
  match: MatchRow,
  players: MatchPlayerRow[],
  games: GameRow[],
): MatchSummary {
  const gameScores: GameScore[] = games
    .filter((game) => game.match_id === match.id)
    .sort((a, b) => a.game_number - b.game_number)
    .map((game) => ({ gameNumber: game.game_number, home: game.home_score, away: game.away_score }));
  const homeGames = gameScores.filter((game) => game.home > game.away).length;
  const awayGames = gameScores.filter((game) => game.away > game.home).length;
  const winner = matchWinner(gameScores);
  const lineup = players.filter((player) => player.match_id === match.id);
  return {
    id: match.id,
    playedAt: iso(match.played_at),
    format: match.format,
    venue: match.venue,
    notes: match.notes,
    durationMinutes: match.duration_minutes,
    isSample: match.is_sample,
    homePlayers: lineup.filter((player) => player.side === "home").sort((a, b) => a.slot - b.slot).map(toPlayer),
    awayPlayers: lineup.filter((player) => player.side === "away").sort((a, b) => a.slot - b.slot).map(toPlayer),
    games: gameScores,
    homeGames,
    awayGames,
    result: winner === "home" ? "win" : "loss",
  };
}

export async function listMatches(owner: string): Promise<MatchSummary[]> {
  const matches = await sql<MatchRow>(
    "select id, played_at, format, venue, notes, duration_minutes, is_sample from matches where owner = $1 order by played_at desc, created_at desc limit 200",
    [owner],
  );
  if (matches.length === 0) return [];
  const ids = matches.map((match) => match.id);
  const players = await sql<MatchPlayerRow>(
    `select mp.match_id, mp.player_id, p.name, p.is_self, mp.side, mp.slot
     from match_players mp
     join players p on p.id = mp.player_id
     where mp.match_id = any($1::text[])`,
    [ids],
  );
  const games = await sql<GameRow>(
    "select match_id, game_number, home_score, away_score from games where match_id = any($1::text[])",
    [ids],
  );
  return matches.map((match) => summarize(match, players, games));
}

export async function getMatch(owner: string, id: string): Promise<MatchDetail | null> {
  const matches = await sql<MatchRow>(
    "select id, played_at, format, venue, notes, duration_minutes, is_sample from matches where owner = $1 and id = $2",
    [owner, id],
  );
  if (!matches[0]) return null;
  const players = await sql<MatchPlayerRow>(
    `select mp.match_id, mp.player_id, p.name, p.is_self, mp.side, mp.slot
     from match_players mp
     join players p on p.id = mp.player_id
     where mp.match_id = $1`,
    [id],
  );
  const games = await sql<GameRow>(
    "select match_id, game_number, home_score, away_score from games where match_id = $1",
    [id],
  );
  const rallies = await sql<RallyRow>(
    "select match_id, game_number, rally_number, winner_side, ending_shot, ending_type from rallies where match_id = $1 order by game_number, rally_number",
    [id],
  );
  return {
    ...summarize(matches[0], players, games),
    rallies: rallies.map((rally) => ({
      gameNumber: rally.game_number,
      rallyNumber: rally.rally_number,
      winnerSide: rally.winner_side,
      endingShot: rally.ending_shot,
      endingType: rally.ending_type,
    })),
  };
}

export async function createMatch(
  owner: string,
  self: Player,
  input: NewMatchInput,
  isSample = false,
): Promise<MatchDetail> {
  const id = randomUUID();
  await withTransaction(async (query) => {
    const homePlayers = [self];
    if (input.format === "doubles" && input.partnerName) {
      homePlayers.push(await findOrCreatePlayer(query, owner, input.partnerName));
    }
    const awayPlayers = [];
    for (const name of input.opponentNames) {
      awayPlayers.push(await findOrCreatePlayer(query, owner, name));
    }
    await query(
      `insert into matches (id, owner, played_at, format, venue, notes, duration_minutes, is_sample)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        owner,
        input.playedAt,
        input.format,
        input.venue ?? "",
        input.notes ?? "",
        input.durationMinutes ?? null,
        isSample,
      ],
    );
    for (const [slot, player] of homePlayers.entries()) {
      await query(
        "insert into match_players (match_id, player_id, side, slot) values ($1, $2, 'home', $3)",
        [id, player.id, slot],
      );
    }
    for (const [slot, player] of awayPlayers.entries()) {
      await query(
        "insert into match_players (match_id, player_id, side, slot) values ($1, $2, 'away', $3)",
        [id, player.id, slot],
      );
    }
    for (const [index, game] of input.games.entries()) {
      await query(
        "insert into games (id, match_id, game_number, home_score, away_score) values ($1, $2, $3, $4, $5)",
        [randomUUID(), id, index + 1, game.home, game.away],
      );
    }
    for (const rally of input.rallies ?? []) {
      await query(
        `insert into rallies (id, match_id, game_number, rally_number, winner_side, ending_shot, ending_type)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          randomUUID(),
          id,
          rally.gameNumber,
          rally.rallyNumber,
          rally.winnerSide,
          rally.endingShot ?? null,
          rally.endingType ?? null,
        ],
      );
    }
  });
  const saved = await getMatch(owner, id);
  if (!saved) throw new Error("Match was not saved");
  return saved;
}

export async function deleteMatch(owner: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from matches where owner = $1 and id = $2 returning id",
    [owner, id],
  );
  return rows.length > 0;
}

export async function countMatches(owner: string): Promise<number> {
  const rows = await sql<{ count: string | number }>(
    "select count(*)::int as count from matches where owner = $1",
    [owner],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function hasSample(owner: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "select id from matches where owner = $1 and is_sample = true limit 1",
    [owner],
  );
  return rows.length > 0;
}

export async function clearSample(owner: string): Promise<number> {
  const rows = await sql<{ id: string }>(
    "delete from matches where owner = $1 and is_sample = true returning id",
    [owner],
  );
  return rows.length;
}

export async function listRallies(owner: string): Promise<RallyRow[]> {
  return sql<RallyRow>(
    `select r.match_id, r.game_number, r.rally_number, r.winner_side, r.ending_shot, r.ending_type
     from rallies r
     join matches m on m.id = r.match_id
     where m.owner = $1`,
    [owner],
  );
}
