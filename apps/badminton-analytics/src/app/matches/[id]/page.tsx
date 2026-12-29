"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { api, formatDate, scoreline } from "@/lib/client";
import type { MatchDetail } from "@/lib/types";

export default function MatchDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [match, setMatch] = useState<MatchDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ match: MatchDetail }>(`/api/matches/${params.id}`)
      .then((data) => setMatch(data.match))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load match"));
  }, [params.id]);

  async function remove() {
    if (!match) return;
    try {
      await api(`/api/matches/${match.id}`, { method: "DELETE" });
      router.push("/matches");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete match");
    }
  }

  return (
    <Shell>
      <Link href="/matches" className="text-sm font-semibold text-[var(--court)]">Back to matches</Link>
      {error ? <p className="card mt-4 p-4 text-[var(--loss)]">{error}</p> : null}
      {match ? (
        <div className="mt-4 space-y-4">
          <div className="card p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
              {formatDate(match.playedAt)} · {match.format}
              {match.isSample ? " · Sample" : ""}
            </p>
            <h2 className="display mt-2 text-4xl">
              {match.result === "win" ? "Win" : "Loss"} {match.homeGames}–{match.awayGames}
            </h2>
            <p className="mt-2 text-lg">
              {match.homePlayers.map((player) => player.name).join(" / ")} vs {match.awayPlayers.map((player) => player.name).join(" / ")}
            </p>
            <p className="mt-3 text-xl font-semibold">{scoreline(match.games)}</p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {match.venue || "Venue not recorded"}
              {match.durationMinutes ? ` · ${match.durationMinutes} min` : ""}
            </p>
            {match.notes ? <p className="mt-3">{match.notes}</p> : null}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {match.games.map((game) => (
              <div key={game.gameNumber} className="card p-4">
                <p className="text-sm text-[var(--muted)]">Game {game.gameNumber}</p>
                <p className="display mt-1 text-3xl">{game.home}–{game.away}</p>
              </div>
            ))}
          </div>

          {match.rallies.length > 0 ? (
            <div className="card p-5">
              <h3 className="display text-2xl">Rally log</h3>
              <p className="mt-1 text-sm text-[var(--muted)]">{match.rallies.length} points recorded</p>
              <div className="mt-4 max-h-80 space-y-2 overflow-auto">
                {match.rallies.map((rally) => (
                  <div key={`${rally.gameNumber}-${rally.rallyNumber}`} className="flex items-center justify-between rounded-xl bg-[var(--paper)] px-3 py-2 text-sm">
                    <span>G{rally.gameNumber} · Rally {rally.rallyNumber}</span>
                    <span className="font-medium">
                      {rally.winnerSide === "home" ? "You" : "Them"}
                      {rally.endingShot ? ` · ${rally.endingShot}` : ""}
                      {rally.endingType ? ` · ${rally.endingType.replaceAll("_", " ")}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="card p-4 text-sm text-[var(--muted)]">This match was logged from the final score, so there is no rally-by-rally record.</p>
          )}

          <button type="button" onClick={() => void remove()} className="text-sm font-semibold text-[var(--loss)]">
            Delete match
          </button>
        </div>
      ) : null}
    </Shell>
  );
}
