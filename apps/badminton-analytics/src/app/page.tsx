"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MatchCard } from "@/components/MatchCard";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/client";
import type { Overview } from "@/lib/types";

export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    return api<Overview>("/api/overview")
      .then((overview) => {
        setData(overview);
        setError("");
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not load analytics");
      });
  }

  useEffect(() => {
    void load();
  }, []);

  async function clearSample() {
    setBusy(true);
    try {
      await api("/api/sample", { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear sample matches");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      {error ? <p className="card mb-4 p-4 text-[var(--loss)]">{error}</p> : null}
      {!data ? <p className="text-[var(--muted)]">Loading your court record…</p> : null}
      {data ? (
        <div className="space-y-5">
          {data.hasSample ? (
            <div className="card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <p className="text-sm">
                Sample matches are loaded so the charts have something to show. Clear them when you start logging your own games.
              </p>
              <button
                type="button"
                onClick={() => void clearSample()}
                disabled={busy}
                className="rounded-full bg-[var(--court)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                Clear sample matches
              </button>
            </div>
          ) : null}

          {data.totals.matches === 0 ? (
            <div className="card p-8 text-center">
              <h2 className="display text-3xl">No matches yet</h2>
              <p className="mt-2 text-[var(--muted)]">Score a live match or log a finished result to start the analytics.</p>
              <div className="mt-5 flex justify-center gap-3">
                <Link href="/play" className="rounded-full bg-[var(--court)] px-4 py-2 text-sm font-semibold text-white">
                  Start scoring
                </Link>
                <Link href="/matches/new" className="rounded-full border border-[var(--line)] px-4 py-2 text-sm font-semibold">
                  Log a result
                </Link>
              </div>
            </div>
          ) : (
            <>
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Record" value={`${data.totals.wins}–${data.totals.losses}`} hint={`${data.totals.winRate}% win rate`} />
                <Stat
                  label="Current streak"
                  value={data.totals.streak.kind === "none" ? "—" : `${data.totals.streak.count} ${data.totals.streak.kind}${data.totals.streak.count === 1 ? "" : "s"}`}
                  hint="Wins or losses in a row"
                />
                <Stat label="Point differential" value={`${data.totals.pointDiff > 0 ? "+" : ""}${data.totals.pointDiff}`} hint={`${data.totals.pointsFor} scored · ${data.totals.pointsAgainst} conceded`} />
                <Stat label="Close games" value={`${data.totals.closeGameWinRate}%`} hint={`${data.totals.closeGames} games decided by 2 or fewer`} />
              </section>

              <section className="grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
                <div className="card p-4">
                  <h2 className="display text-2xl">Win rate by day</h2>
                  <div className="mt-4 h-64" style={{ minHeight: 256 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.trend}>
                        <CartesianGrid stroke="#e4ddd0" vertical={false} />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Line type="linear" dataKey="winRate" stroke="#0d4a36" strokeWidth={3} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="card p-4">
                  <h2 className="display text-2xl">Recent form</h2>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {data.form.map((item) => (
                      <Link
                        key={item.id}
                        href={`/matches/${item.id}`}
                        className={`rounded-full px-3 py-1 text-sm font-semibold ${
                          item.result === "win" ? "bg-emerald-100 text-[var(--win)]" : "bg-red-100 text-[var(--loss)]"
                        }`}
                        title={item.label}
                      >
                        {item.result === "win" ? "W" : "L"}
                      </Link>
                    ))}
                  </div>
                  <dl className="mt-6 space-y-3 text-sm">
                    <Row label="Games" value={`${data.totals.gamesWon}–${data.totals.gamesLost}`} />
                    <Row label="Average points" value={String(data.totals.avgPointsFor)} />
                    <Row label="Singles win rate" value={data.totals.singlesWinRate == null ? "—" : `${data.totals.singlesWinRate}%`} />
                    <Row label="Doubles win rate" value={data.totals.doublesWinRate == null ? "—" : `${data.totals.doublesWinRate}%`} />
                  </dl>
                </div>
              </section>

              <section className="grid gap-5 lg:grid-cols-2">
                <div className="card p-4">
                  <h2 className="display text-2xl">How points end</h2>
                  <div className="mt-4 h-64" style={{ minHeight: 256 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.shots}>
                        <CartesianGrid stroke="#e4ddd0" vertical={false} />
                        <XAxis dataKey="shot" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="winners" fill="#0d4a36" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="errors" fill="#d7a441" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="mt-2 text-xs text-[var(--muted)]">Green is points you won on that shot. Gold is points you lost on it.</p>
                </div>
                <div className="card overflow-hidden">
                  <div className="p-4">
                    <h2 className="display text-2xl">Head to head</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[var(--paper-2)] text-[var(--muted)]">
                        <tr>
                          <th className="px-4 py-2 font-medium">Opponent</th>
                          <th className="px-4 py-2 font-medium">Played</th>
                          <th className="px-4 py-2 font-medium">Record</th>
                          <th className="px-4 py-2 font-medium">Win %</th>
                          <th className="px-4 py-2 font-medium">Diff</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.headToHead.map((row) => (
                          <tr key={row.playerId} className="border-t border-[var(--line)]">
                            <td className="px-4 py-3 font-medium">{row.name}</td>
                            <td className="px-4 py-3">{row.played}</td>
                            <td className="px-4 py-3">{row.wins}–{row.losses}</td>
                            <td className="px-4 py-3">{row.winRate}%</td>
                            <td className="px-4 py-3">{row.pointDiff > 0 ? "+" : ""}{row.pointDiff}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="display text-2xl">Latest matches</h2>
                  <Link href="/matches" className="text-sm font-semibold text-[var(--court)]">See all</Link>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {data.recent.map((match) => (
                    <MatchCard key={match.id} match={match} />
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      ) : null}
    </Shell>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">{label}</p>
      <p className="display mt-2 text-3xl">{value}</p>
      <p className="mt-1 text-sm text-[var(--muted)]">{hint}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-[var(--line)] pb-2">
      <dt className="text-[var(--muted)]">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
