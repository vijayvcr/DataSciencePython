"use client";

import { FormEvent, useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/client";
import type { Overview, Player } from "@/lib/types";

export default function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");

  function load() {
    return Promise.all([
      api<{ players: Player[] }>("/api/players"),
      api<Overview>("/api/overview"),
    ]).then(([playerData, overviewData]) => {
      setPlayers(playerData.players);
      setOverview(overviewData);
    });
  }

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load players"));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "");
    try {
      await api("/api/players", { method: "POST", body: JSON.stringify({ name }) });
      form.reset();
      await load();
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add player");
    }
  }

  return (
    <Shell>
      <h2 className="display text-3xl">Players</h2>
      <p className="mt-1 text-[var(--muted)]">Opponents and partners from your match log.</p>
      <form onSubmit={(event) => void onSubmit(event)} className="card mt-4 flex flex-col gap-3 p-4 md:flex-row">
        <input name="name" required placeholder="Add a player" className="flex-1 rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
        <button className="rounded-full bg-[var(--court)] px-4 py-2 text-sm font-semibold text-white">Add player</button>
      </form>
      {error ? <p className="mt-3 text-sm text-[var(--loss)]">{error}</p> : null}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {players.map((player) => {
          const record = overview?.headToHead.find((row) => row.playerId === player.id);
          return (
            <div key={player.id} className="card p-4">
              <p className="text-lg font-semibold">{player.name}{player.isSelf ? " · You" : ""}</p>
              {record ? (
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {record.wins}–{record.losses} · {record.winRate}% win rate · point diff {record.pointDiff > 0 ? "+" : ""}{record.pointDiff}
                </p>
              ) : (
                <p className="mt-1 text-sm text-[var(--muted)]">{player.isSelf ? "Your matches are logged from this side of the net." : "No matches against this player yet."}</p>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}
