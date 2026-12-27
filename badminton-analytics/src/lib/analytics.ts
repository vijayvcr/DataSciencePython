import { listMatches, listRallies, hasSample } from "./store";
import type { MatchSummary, Overview } from "./types";

function rate(wins: number, played: number): number {
  if (played === 0) return 0;
  return Math.round((wins / played) * 1000) / 10;
}

function dayKey(isoDate: string): string {
  return isoDate.slice(0, 10);
}

export async function buildOverview(
  owner: string,
  viewerName: string,
  simulated: boolean,
): Promise<Overview> {
  const matches = await listMatches(owner);
  const rallies = await listRallies(owner);
  const chronological = [...matches].reverse();

  const wins = matches.filter((match) => match.result === "win").length;
  const losses = matches.length - wins;
  let gamesWon = 0;
  let gamesLost = 0;
  let pointsFor = 0;
  let pointsAgainst = 0;
  let closeGames = 0;
  let closeWins = 0;
  let singlesPlayed = 0;
  let singlesWins = 0;
  let doublesPlayed = 0;
  let doublesWins = 0;

  for (const match of matches) {
    gamesWon += match.homeGames;
    gamesLost += match.awayGames;
    if (match.format === "singles") {
      singlesPlayed += 1;
      if (match.result === "win") singlesWins += 1;
    } else {
      doublesPlayed += 1;
      if (match.result === "win") doublesWins += 1;
    }
    for (const game of match.games) {
      pointsFor += game.home;
      pointsAgainst += game.away;
      if (Math.abs(game.home - game.away) <= 2) {
        closeGames += 1;
        if (game.home > game.away) closeWins += 1;
      }
    }
  }

  let streakKind: "win" | "loss" | "none" = "none";
  let streakCount = 0;
  for (const match of matches) {
    if (streakKind === "none") {
      streakKind = match.result;
      streakCount = 1;
    } else if (match.result === streakKind) {
      streakCount += 1;
    } else {
      break;
    }
  }

  const gamesPlayed = gamesWon + gamesLost;
  const byDay = new Map<string, { wins: number; losses: number }>();
  for (const match of chronological) {
    const key = dayKey(match.playedAt);
    const bucket = byDay.get(key) ?? { wins: 0, losses: 0 };
    if (match.result === "win") bucket.wins += 1;
    else bucket.losses += 1;
    byDay.set(key, bucket);
  }

  const opponents = new Map<
    string,
    { playerId: string; name: string; played: number; wins: number; losses: number; pointDiff: number }
  >();
  for (const match of matches) {
    const diff =
      match.games.reduce((sum, game) => sum + game.home, 0) -
      match.games.reduce((sum, game) => sum + game.away, 0);
    for (const opponent of match.awayPlayers) {
      const current = opponents.get(opponent.id) ?? {
        playerId: opponent.id,
        name: opponent.name,
        played: 0,
        wins: 0,
        losses: 0,
        pointDiff: 0,
      };
      current.played += 1;
      if (match.result === "win") current.wins += 1;
      else current.losses += 1;
      current.pointDiff += diff;
      opponents.set(opponent.id, current);
    }
  }

  const shotMap = new Map<string, { winners: number; errors: number }>();
  const endingMap = new Map<string, { type: string; count: number; forHome: boolean }>();
  for (const rally of rallies) {
    if (rally.ending_shot) {
      const bucket = shotMap.get(rally.ending_shot) ?? { winners: 0, errors: 0 };
      const homeWon = rally.winner_side === "home";
      const isError = rally.ending_type === "unforced_error" || rally.ending_type === "forced_error" || rally.ending_type === "service_fault";
      if (homeWon && !isError) bucket.winners += 1;
      if (!homeWon && isError) bucket.errors += 1;
      if (homeWon && isError) bucket.winners += 1;
      if (!homeWon && !isError) bucket.errors += 1;
      shotMap.set(rally.ending_shot, bucket);
    }
    if (rally.ending_type) {
      const key = `${rally.winner_side}:${rally.ending_type}`;
      const current = endingMap.get(key) ?? {
        type: rally.ending_type,
        count: 0,
        forHome: rally.winner_side === "home",
      };
      current.count += 1;
      endingMap.set(key, current);
    }
  }

  return {
    viewerName,
    simulated,
    hasSample: await hasSample(owner),
    totals: {
      matches: matches.length,
      wins,
      losses,
      winRate: rate(wins, matches.length),
      gamesWon,
      gamesLost,
      pointsFor,
      pointsAgainst,
      pointDiff: pointsFor - pointsAgainst,
      avgPointsFor: gamesPlayed === 0 ? 0 : Math.round((pointsFor / gamesPlayed) * 10) / 10,
      closeGames,
      closeGameWinRate: rate(closeWins, closeGames),
      streak: { kind: streakKind, count: streakCount },
      singlesWinRate: singlesPlayed === 0 ? null : rate(singlesWins, singlesPlayed),
      doublesWinRate: doublesPlayed === 0 ? null : rate(doublesWins, doublesPlayed),
    },
    form: matches.slice(0, 10).map((match) => ({
      id: match.id,
      result: match.result,
      label: labelMatch(match),
    })),
    trend: [...byDay.entries()].map(([date, bucket]) => ({
      date,
      wins: bucket.wins,
      losses: bucket.losses,
      winRate: rate(bucket.wins, bucket.wins + bucket.losses),
    })),
    headToHead: [...opponents.values()]
      .map((row) => ({ ...row, winRate: rate(row.wins, row.played) }))
      .sort((a, b) => b.played - a.played || b.winRate - a.winRate),
    shots: [...shotMap.entries()]
      .map(([shot, counts]) => ({ shot, ...counts }))
      .sort((a, b) => b.winners + b.errors - (a.winners + a.errors)),
    endings: [...endingMap.values()].sort((a, b) => b.count - a.count),
    recent: matches.slice(0, 6),
  };
}

export function labelMatch(match: MatchSummary): string {
  const opponents = match.awayPlayers.map((player) => player.name).join(" / ");
  return `${match.result === "win" ? "W" : "L"} vs ${opponents}`;
}
