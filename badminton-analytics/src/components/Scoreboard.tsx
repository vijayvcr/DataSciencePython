import { PLAYER_COLORS } from "@/lib/client";
import { playerName, teamName, type MatchSetup } from "@/lib/model";
import { sideOf, type ScoreState, type Side } from "@/lib/scoring";

export function Scoreboard({ setup, state, compact = false }: { setup: MatchSetup; state: ScoreState; compact?: boolean }) {
  const row = (side: Side) => {
    const score = side === "home" ? state.home : state.away;
    const games = side === "home" ? state.homeGames : state.awayGames;
    const serving = !state.winner && sideOf(state.server) === side;
    return (
      <div className="flex items-center gap-3">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: PLAYER_COLORS[`${side}0`] }} />
        <div className="min-w-0 flex-1">
          <p className={`truncate font-semibold ${compact ? "text-sm" : "text-lg"}`}>{teamName(setup, side)}</p>
          {serving ? (
            <p className="truncate text-xs text-white/70">
              {setup.format === "doubles" ? `${playerName(setup, state.server)} serves` : "Serving"} from the {state.serveCourt}
            </p>
          ) : null}
        </div>
        <span className="text-sm text-white/60">{games}</span>
        <span className={`display w-14 text-right tabular-nums ${compact ? "text-3xl" : "text-5xl"}`}>{score}</span>
      </div>
    );
  };
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-xs uppercase tracking-[0.16em] text-white/60">
        <span>{state.winner ? `${teamName(setup, state.winner)} won` : `Game ${state.game}`}</span>
        <span>{state.games.map((g) => `${g.home}–${g.away}`).join("  ")}</span>
      </div>
      {row("home")}
      {row("away")}
    </div>
  );
}
