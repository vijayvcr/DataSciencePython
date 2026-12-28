"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/client";
import { canAddPoint, gameWinner, isMatchComplete } from "@/lib/scoring";
import {
  ENDING_SHOTS,
  ENDING_TYPES,
  type EndingShot,
  type EndingType,
  type MatchDetail,
  type MatchFormat,
  type Side,
} from "@/lib/types";

type RallyDraft = {
  gameNumber: number;
  rallyNumber: number;
  winnerSide: Side;
  endingShot: EndingShot | null;
  endingType: EndingType | null;
};

type LiveState = {
  format: MatchFormat;
  partner: string;
  opponent1: string;
  opponent2: string;
  venue: string;
  startedAt: number;
  games: { home: number; away: number }[];
  home: number;
  away: number;
  rallies: RallyDraft[];
  pending: Side | null;
  breakScore: { home: number; away: number } | null;
};

const STORAGE_KEY = "shuttlewise-live";

function parseLiveState(raw: string): LiveState | null {
  try {
    const saved = JSON.parse(raw) as LiveState;
    if (!saved || typeof saved !== "object" || !Array.isArray(saved.games) || !Array.isArray(saved.rallies)) {
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export default function PlayPage() {
  const router = useRouter();
  const [state, setState] = useState<LiveState | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const savedRaw = useSyncExternalStore(
    () => () => undefined,
    () => sessionStorage.getItem(STORAGE_KEY),
    () => null,
  );
  const restored = !dismissed && !state && savedRaw ? parseLiveState(savedRaw) : null;
  const match = state ?? restored;

  const finishedGames = match?.games ?? [];
  const currentGame = finishedGames.length + 1;
  const matchOver = match ? isMatchComplete(match.games) : false;
  const homeGames = finishedGames.filter((game) => game.home > game.away).length;
  const awayGames = finishedGames.filter((game) => game.away > game.home).length;

  function commit(next: LiveState) {
    setDismissed(false);
    setState(next);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function start(form: FormData) {
    const format = String(form.get("format")) === "doubles" ? "doubles" : "singles";
    const next: LiveState = {
      format,
      partner: String(form.get("partner") ?? "").trim(),
      opponent1: String(form.get("opponent1") ?? "").trim(),
      opponent2: String(form.get("opponent2") ?? "").trim(),
      venue: String(form.get("venue") ?? "").trim(),
      startedAt: Date.now(),
      games: [],
      home: 0,
      away: 0,
      rallies: [],
      pending: null,
      breakScore: null,
    };
    if (!next.opponent1 || (format === "doubles" && (!next.partner || !next.opponent2))) {
      setError("Add every player before the first serve.");
      return;
    }
    setError("");
    commit(next);
  }

  function award(side: Side) {
    if (!match || matchOver || match.pending || match.breakScore) return;
    if (!canAddPoint(match.home, match.away)) return;
    commit({ ...match, pending: side });
  }

  function confirmPoint(shot: EndingShot | null, type: EndingType | null) {
    if (!match?.pending) return;
    const home = match.home + (match.pending === "home" ? 1 : 0);
    const away = match.away + (match.pending === "away" ? 1 : 0);
    const rally: RallyDraft = {
      gameNumber: match.games.length + 1,
      rallyNumber: match.rallies.filter((item) => item.gameNumber === match.games.length + 1).length + 1,
      winnerSide: match.pending,
      endingShot: shot,
      endingType: type,
    };
    const winner = gameWinner(home, away);
    if (winner) {
      commit({
        ...match,
        games: [...match.games, { home, away }],
        home,
        away,
        rallies: [...match.rallies, rally],
        pending: null,
        breakScore: { home, away },
      });
      return;
    }
    commit({ ...match, home, away, rallies: [...match.rallies, rally], pending: null });
  }

  function undo() {
    if (!match || match.rallies.length === 0) return;
    const rallies = match.rallies.slice(0, -1);
    const games: { home: number; away: number }[] = [];
    let home = 0;
    let away = 0;
    let finished: { home: number; away: number } | null = null;
    for (const rally of rallies) {
      if (finished) {
        home = 0;
        away = 0;
        finished = null;
      }
      if (rally.winnerSide === "home") home += 1;
      else away += 1;
      if (gameWinner(home, away)) {
        finished = { home, away };
        games.push(finished);
      }
    }
    commit({
      ...match,
      games,
      home: finished ? finished.home : home,
      away: finished ? finished.away : away,
      rallies,
      pending: null,
      breakScore: finished,
    });
  }

  async function saveMatch() {
    if (!match || !isMatchComplete(match.games)) return;
    setSaving(true);
    setError("");
    try {
      const durationMinutes = Math.max(1, Math.round((Date.now() - match.startedAt) / 60000));
      const result = await api<{ match: MatchDetail }>("/api/matches", {
        method: "POST",
        body: JSON.stringify({
          playedAt: new Date().toISOString(),
          format: match.format,
          venue: match.venue,
          durationMinutes,
          partnerName: match.format === "doubles" ? match.partner : undefined,
          opponentNames: match.format === "doubles" ? [match.opponent1, match.opponent2] : [match.opponent1],
          games: match.games,
          rallies: match.rallies,
        }),
      });
      sessionStorage.removeItem(STORAGE_KEY);
      setDismissed(true);
      setState(null);
      router.push(`/matches/${result.match.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save match");
    } finally {
      setSaving(false);
    }
  }

  const serverLabel = useMemo(() => {
    if (!match) return "";
    const last = [...match.rallies].reverse().find((rally) => rally.gameNumber === match.games.length + 1);
    if (!last) return "You serve first";
    return last.winnerSide === "home" ? "You serve" : "They serve";
  }, [match]);

  return (
    <Shell>
      {!match ? (
        <form
          className="card space-y-4 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            start(new FormData(event.currentTarget));
          }}
        >
          <h2 className="display text-3xl">Score a live match</h2>
          <p className="text-sm text-[var(--muted)]">Tap the winner of each rally. Optional shot tags feed the point charts.</p>
          <label className="block text-sm">
            Format
            <select name="format" className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2">
              <option value="singles">Singles</option>
              <option value="doubles">Doubles</option>
            </select>
          </label>
          <label className="block text-sm">
            Partner (doubles)
            <input name="partner" className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
          </label>
          <label className="block text-sm">
            Opponent
            <input name="opponent1" required className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
          </label>
          <label className="block text-sm">
            Second opponent (doubles)
            <input name="opponent2" className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
          </label>
          <label className="block text-sm">
            Venue
            <input name="venue" className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
          </label>
          {error ? <p className="text-sm text-[var(--loss)]">{error}</p> : null}
          <button className="rounded-full bg-[var(--court)] px-5 py-2.5 text-sm font-semibold text-white">Start match</button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="court-grid overflow-hidden rounded-[28px] bg-[var(--court-deep)] p-5 text-white">
            <div className="flex items-center justify-between text-sm text-white/70">
              <span>
                Game {Math.min(currentGame, 3)} · {match.format}
              </span>
              <span>{serverLabel}</span>
            </div>
            <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
              <div>
                <p className="text-sm text-white/70">You</p>
                <p className="display text-7xl leading-none">{match.home}</p>
              </div>
              <p className="text-sm text-white/60">
                {homeGames}–{awayGames}
              </p>
              <div>
                <p className="text-sm text-white/70">
                  {match.opponent1}
                  {match.opponent2 ? ` / ${match.opponent2}` : ""}
                </p>
                <p className="display text-7xl leading-none">{match.away}</p>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => award("home")}
                className="rounded-2xl bg-[var(--gold)] py-4 text-lg font-semibold text-[var(--court-deep)]"
              >
                Point to you
              </button>
              <button type="button" onClick={() => award("away")} className="rounded-2xl bg-white/10 py-4 text-lg font-semibold">
                Point to them
              </button>
            </div>
          </div>

          {match.pending ? (
            <div className="card p-4">
              <p className="font-semibold">How did the rally end?</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {ENDING_SHOTS.map((shot) => (
                  <button
                    key={shot}
                    type="button"
                    onClick={() => confirmPoint(shot, match.pending === "home" ? "winner" : "forced_error")}
                    className="rounded-full bg-[var(--paper)] px-3 py-1.5 text-sm capitalize"
                  >
                    {shot}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {ENDING_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => confirmPoint(null, type)}
                    className="rounded-full border border-[var(--line)] px-3 py-1.5 text-sm"
                  >
                    {type.replaceAll("_", " ")}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => confirmPoint(null, null)}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold text-[var(--court)]"
                >
                  Skip tag
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={undo} className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-semibold">
              Undo last point
            </button>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem(STORAGE_KEY);
                setState(null);
                setDismissed(true);
              }}
              className="rounded-full px-4 py-2 text-sm font-semibold text-[var(--loss)]"
            >
              Discard match
            </button>
          </div>

          {match.breakScore && !matchOver ? (
            <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="font-semibold">
                Game to {match.breakScore.home > match.breakScore.away ? "you" : "them"} {match.breakScore.home}–
                {match.breakScore.away}
              </p>
              <button
                type="button"
                onClick={() => commit({ ...match, home: 0, away: 0, breakScore: null })}
                className="rounded-full bg-[var(--court)] px-4 py-2 text-sm font-semibold text-white"
              >
                Next game
              </button>
            </div>
          ) : null}

          {match.games.length > 0 ? (
            <div className="card p-4">
              <p className="text-sm text-[var(--muted)]">Completed games</p>
              <p className="mt-1 text-lg font-semibold">{match.games.map((game) => `${game.home}–${game.away}`).join("   ")}</p>
            </div>
          ) : null}

          {matchOver ? (
            <div className="card p-5">
              <h3 className="display text-3xl">{homeGames > awayGames ? "You won the match" : "Match over"}</h3>
              <p className="mt-2 text-[var(--muted)]">Save it to update your analytics.</p>
              {error ? <p className="mt-2 text-sm text-[var(--loss)]">{error}</p> : null}
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveMatch()}
                className="mt-4 rounded-full bg-[var(--court)] px-5 py-2.5 text-sm font-semibold text-white"
              >
                {saving ? "Saving…" : "Save match"}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </Shell>
  );
}
