export type Side = "home" | "away";

export function otherSide(side: Side): Side {
  return side === "home" ? "away" : "home";
}

export function isFinishedGame(home: number, away: number): boolean {
  if (!Number.isInteger(home) || !Number.isInteger(away)) return false;
  if (home < 0 || away < 0 || home === away) return false;
  const hi = Math.max(home, away);
  const lo = Math.min(home, away);
  if (hi > 30 || lo > 29) return false;
  if (hi < 21) return false;
  if (hi === 21) return lo <= 19;
  if (hi < 30) return lo === hi - 2 && lo >= 20;
  return lo === 28 || lo === 29;
}

export function gameWinner(home: number, away: number): Side | null {
  if (!isFinishedGame(home, away)) return null;
  return home > away ? "home" : "away";
}

export function matchWinner(games: { home: number; away: number }[]): Side | null {
  let homeGames = 0;
  let awayGames = 0;
  for (const game of games) {
    const winner = gameWinner(game.home, game.away);
    if (!winner) return null;
    if (winner === "home") homeGames += 1;
    else awayGames += 1;
  }
  if (homeGames === 2 && awayGames < 2) return "home";
  if (awayGames === 2 && homeGames < 2) return "away";
  return null;
}

export function isMatchComplete(games: { home: number; away: number }[]): boolean {
  if (games.length < 2 || games.length > 3) return false;
  const winner = matchWinner(games);
  if (!winner) return false;
  let homeGames = 0;
  let awayGames = 0;
  for (let i = 0; i < games.length; i += 1) {
    const gameWinnerSide = gameWinner(games[i].home, games[i].away);
    if (!gameWinnerSide) return false;
    if (gameWinnerSide === "home") homeGames += 1;
    else awayGames += 1;
    if ((homeGames === 2 || awayGames === 2) && i !== games.length - 1) return false;
  }
  return homeGames === 2 || awayGames === 2;
}

export function nextServer(current: Side, winner: Side): Side {
  return winner;
}

export function canAddPoint(home: number, away: number): boolean {
  return !isFinishedGame(home, away) && home < 30 && away < 30;
}
