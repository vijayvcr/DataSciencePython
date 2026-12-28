import { linkRallies, type LinkedRally } from "./analysis";
import { playerName, teamName, type Analysis, type MatchSetup, type PointEvent } from "./model";
import { replayScore, sideOf, type Side } from "./scoring";

export type TeamRallyStats = {
  side: Side;
  won: number;
  serveWon: number;
  servePlayed: number;
  receiveWon: number;
  receivePlayed: number;
  short: [number, number];
  medium: [number, number];
  long: [number, number];
  longestRun: number;
};

export function rallyLength(r: { start: number; end: number }) {
  return Math.max(0, r.end - r.start);
}

export function scoreStats(setup: MatchSetup, points: PointEvent[], analysis: Analysis) {
  const score = replayScore(setup, points.map((p) => p.winner));
  const linked = linkRallies(analysis.rallies, points);
  const byPoint = new Map<number, LinkedRally>();
  for (const l of linked) if (l.pointIndex !== null) byPoint.set(l.pointIndex, l);

  const teams = (["home", "away"] as Side[]).map((side): TeamRallyStats => {
    const s: TeamRallyStats = { side, won: 0, serveWon: 0, servePlayed: 0, receiveWon: 0, receivePlayed: 0, short: [0, 0], medium: [0, 0], long: [0, 0], longestRun: 0 };
    let run = 0;
    for (const p of score.points) {
      const won = p.winner === side;
      if (won) {
        s.won += 1;
        run += 1;
        s.longestRun = Math.max(s.longestRun, run);
      } else run = 0;
      if (sideOf(p.server) === side) {
        s.servePlayed += 1;
        if (won) s.serveWon += 1;
      } else {
        s.receivePlayed += 1;
        if (won) s.receiveWon += 1;
      }
      const l = byPoint.get(p.index);
      if (l) {
        const len = rallyLength(l.rally);
        const bucket = len < 5 ? s.short : len < 12 ? s.medium : s.long;
        bucket[1] += 1;
        if (won) bucket[0] += 1;
      }
    }
    return s;
  });
  return { score, linked, teams };
}

export function insights(setup: MatchSetup, points: PointEvent[], analysis: Analysis): string[] {
  const out: string[] = [];
  const { teams } = scoreStats(setup, points, analysis);
  const home = teams[0];
  const name = teamName(setup, "home");

  if (home.servePlayed >= 4 && home.receivePlayed >= 4) {
    const serve = home.serveWon / home.servePlayed;
    const receive = home.receiveWon / home.receivePlayed;
    if (Math.abs(serve - receive) > 0.15) {
      out.push(
        serve > receive
          ? `${name} won ${Math.round(serve * 100)}% of points on serve but ${Math.round(receive * 100)}% when receiving. Work on the return of serve.`
          : `${name} won ${Math.round(receive * 100)}% of points when receiving but ${Math.round(serve * 100)}% on serve. Vary the serve.`,
      );
    }
  }
  if (home.short[1] >= 3 && home.long[1] >= 3) {
    const s = home.short[0] / home.short[1];
    const l = home.long[0] / home.long[1];
    if (l - s > 0.2) out.push(`${name} did better in long rallies (${Math.round(l * 100)}%) than short ones (${Math.round(s * 100)}%).`);
    if (s - l > 0.2) out.push(`${name} did better in short rallies (${Math.round(s * 100)}%) than long ones (${Math.round(l * 100)}%).`);
  }

  for (const p of analysis.players) {
    if (sideOf(p.player) !== "home" || p.tracked < 0.2) continue;
    const who = playerName(setup, p.player);
    if (p.back > 0.5) out.push(`${who} spent ${Math.round(p.back * 100)}% of rally time in the back court.`);
    if (p.front > 0.5) out.push(`${who} spent ${Math.round(p.front * 100)}% of rally time near the net.`);
    if (Math.abs(p.left - p.right) > 0.35) out.push(`${who} was on the ${p.left > p.right ? "left" : "right"} side ${Math.round(Math.max(p.left, p.right) * 100)}% of the time.`);
    if (p.recovery !== null && p.recovery > 1.8 && p.hits >= 5) out.push(`${who} was ${p.recovery.toFixed(1)} m from base one second after hitting. Recover toward the centre sooner.`);
    const m = p.movement;
    if (m.length >= 6 && analysis.duration > 300) {
      const third = Math.floor(m.length / 3);
      const early = m.slice(0, third).reduce((a, b) => a + b, 0);
      const late = m.slice(-third).reduce((a, b) => a + b, 0);
      if (early > 0 && late < early * 0.7) out.push(`${who}'s movement dropped ${Math.round((1 - late / early) * 100)}% by the end of the recording.`);
    }
  }

  const pair = analysis.pairs.find((p) => p.side === "home");
  if (pair && pair.attack + pair.defence > 0) {
    if (pair.defence > 0.6) out.push(`${name} were side by side ${Math.round(pair.defence * 100)}% of the time, a mostly defensive formation.`);
    if (pair.attack > 0.6) out.push(`${name} held a front-and-back attacking formation ${Math.round(pair.attack * 100)}% of the time.`);
    if (pair.spacing > 0 && pair.spacing < 1.8) out.push(`${name} stood close together (${pair.spacing.toFixed(1)} m apart), leaving space on the court.`);
    const a = analysis.players.find((p) => p.player === "home0");
    const b = analysis.players.find((p) => p.player === "home1");
    if (a && b && a.hits + b.hits >= 10) {
      const share = a.hits / (a.hits + b.hits);
      if (share > 0.65 || share < 0.35) {
        const busy = share > 0.5 ? a : b;
        out.push(`${playerName(setup, busy.player)} took ${Math.round(Math.max(share, 1 - share) * 100)}% of the pair's shots.`);
      }
    }
  }
  return out;
}
