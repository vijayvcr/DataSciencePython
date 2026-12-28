export type Side = "home" | "away";
export type MatchFormat = "singles" | "doubles";
export type Rules = 21 | 15;
export type Court = "left" | "right";

export type PlayerId = "home0" | "home1" | "away0" | "away1";

export function otherSide(side: Side): Side {
  return side === "home" ? "away" : "home";
}

export function sideOf(player: PlayerId): Side {
  return player.startsWith("home") ? "home" : "away";
}

export function playersFor(format: MatchFormat): PlayerId[] {
  return format === "doubles" ? ["home0", "home1", "away0", "away1"] : ["home0", "away0"];
}

export function capFor(rules: Rules): number {
  return rules === 21 ? 30 : 21;
}

export function intervalFor(rules: Rules): number {
  return rules === 21 ? 11 : 8;
}

export function gameWinner(home: number, away: number, rules: Rules = 21): Side | null {
  const cap = capFor(rules);
  const hi = Math.max(home, away);
  const lo = Math.min(home, away);
  if (hi >= cap || (hi >= rules && hi - lo >= 2)) return home > away ? "home" : "away";
  return null;
}

export type ScoreConfig = {
  format: MatchFormat;
  rules: Rules;
  firstServer: Side;
  /** Physical end of the court the home side starts on. */
  homeStartsNear: boolean;
};

export type ScoredPoint = {
  index: number;
  game: number;
  winner: Side;
  server: PlayerId;
  receiver: PlayerId;
  serveCourt: Court;
  home: number;
  away: number;
  homeNear: boolean;
};

export type ScoreState = {
  game: number;
  home: number;
  away: number;
  homeGames: number;
  awayGames: number;
  games: { home: number; away: number }[];
  server: PlayerId;
  receiver: PlayerId;
  serveCourt: Court;
  homeNear: boolean;
  winner: Side | null;
  points: ScoredPoint[];
};

type Positions = { left: PlayerId; right: PlayerId };

function startPositions(side: Side, format: MatchFormat): Positions {
  const first = `${side}0` as PlayerId;
  const second = (format === "doubles" ? `${side}1` : `${side}0`) as PlayerId;
  return { right: first, left: second };
}

/** Replays a list of rally winners into the full score, serve and end state. */
export function replayScore(config: ScoreConfig, winners: Side[]): ScoreState {
  let home = 0;
  let away = 0;
  let homeGames = 0;
  let awayGames = 0;
  let game = 1;
  let serving: Side = config.firstServer;
  let homeNear = config.homeStartsNear;
  let positions: Record<Side, Positions> = {
    home: startPositions("home", config.format),
    away: startPositions("away", config.format),
  };
  const games: { home: number; away: number }[] = [];
  const points: ScoredPoint[] = [];
  let winner: Side | null = null;
  let swappedInDecider = false;

  const serveInfo = () => {
    const score = serving === "home" ? home : away;
    const court: Court = score % 2 === 0 ? "right" : "left";
    return {
      court,
      server: positions[serving][court],
      receiver: positions[otherSide(serving)][court],
    };
  };

  for (const [index, pointWinner] of winners.entries()) {
    if (winner) break;
    const info = serveInfo();
    if (pointWinner === "home") home += 1;
    else away += 1;
    points.push({
      index,
      game,
      winner: pointWinner,
      server: info.server,
      receiver: info.receiver,
      serveCourt: info.court,
      home,
      away,
      homeNear,
    });

    if (pointWinner === serving) {
      const p = positions[serving];
      positions[serving] = { left: p.right, right: p.left };
    } else {
      serving = pointWinner;
    }

    const done = gameWinner(home, away, config.rules);
    if (done) {
      games.push({ home, away });
      if (done === "home") homeGames += 1;
      else awayGames += 1;
      if (homeGames === 2 || awayGames === 2) {
        winner = done;
        break;
      }
      game += 1;
      home = 0;
      away = 0;
      serving = done;
      homeNear = !homeNear;
      positions = {
        home: startPositions("home", config.format),
        away: startPositions("away", config.format),
      };
    } else if (game === 3 && !swappedInDecider && Math.max(home, away) === intervalFor(config.rules)) {
      swappedInDecider = true;
      homeNear = !homeNear;
    }
  }

  const info = serveInfo();
  return {
    game,
    home,
    away,
    homeGames,
    awayGames,
    games,
    server: info.server,
    receiver: info.receiver,
    serveCourt: info.court,
    homeNear,
    winner,
    points,
  };
}

export function isNear(player: PlayerId, homeNear: boolean): boolean {
  return (sideOf(player) === "home") === homeNear;
}
