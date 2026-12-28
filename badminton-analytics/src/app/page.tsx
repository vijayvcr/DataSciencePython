"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { api, clock, formatDate } from "@/lib/client";
import { teamName, type RecordingSummary } from "@/lib/model";
import { replayScore } from "@/lib/scoring";

export default function HomePage() {
  const [recordings, setRecordings] = useState<RecordingSummary[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "singles" | "doubles">("all");

  useEffect(() => {
    api<{ recordings: RecordingSummary[] }>("/api/recordings")
      .then((d) => setRecordings(d.recordings))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load recordings"));
  }, []);

  const visible = (recordings ?? []).filter((r) => filter === "all" || r.setup.format === filter);

  return (
    <Shell>
      <section className="court-grid overflow-hidden rounded-[28px] bg-[var(--court-deep)] p-6 text-white md:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--gold)]">Video match analysis</p>
        <h1 className="display mt-3 max-w-2xl text-4xl leading-tight md:text-5xl">Record the match. Score it live. Review every rally.</h1>
        <p className="mt-3 max-w-xl text-white/75">
          Prop your phone behind the baseline for singles or doubles. Shuttlewise tracks the players, keeps score as you play, and turns the
          recording into a full match report.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/record" className="btn btn-gold">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Record a match
          </Link>
          <Link href="/record?source=upload" className="btn bg-white/10">
            Analyze a video
          </Link>
        </div>
      </section>

      <section className="mt-5 grid gap-3 md:grid-cols-3">
        {[
          ["1. Set up", "Pick singles or doubles, name the players and line up the court corners."],
          ["2. Play", "The camera records while the live scoreboard tracks points, serve and ends."],
          ["3. Review", "Get movement heatmaps, shot mix, rally stats and doubles formations from the video."],
        ].map(([title, body]) => (
          <div key={title} className="card p-4">
            <p className="font-semibold">{title}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{body}</p>
          </div>
        ))}
      </section>

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="display text-2xl">Your matches</h2>
          <div className="flex gap-2">
            {(["all", "singles", "doubles"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium capitalize ${filter === f ? "bg-[var(--court)] text-white" : "bg-white/80"}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        {error ? <p className="card p-4 text-[var(--loss)]">{error}</p> : null}
        {!recordings && !error ? <p className="text-[var(--muted)]">Loading matches…</p> : null}
        {recordings && visible.length === 0 ? (
          <p className="card p-6 text-[var(--muted)]">No recorded matches yet. Record one or upload a video to see your first report.</p>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((r) => {
            const s = replayScore(
              r.setup,
              r.points.map((p) => p.winner),
            );
            const games = s.winner || (s.home === 0 && s.away === 0) ? s.games : [...s.games, { home: s.home, away: s.away }];
            return (
              <Link key={r.id} href={`/report/${r.id}`} className="card block p-4 transition hover:-translate-y-0.5">
                <p className="eyebrow">
                  {formatDate(r.playedAt)} · {r.setup.format} · {clock(r.durationSeconds)}
                </p>
                <p className="mt-2 font-semibold">
                  {teamName(r.setup, "home")} <span className="text-[var(--muted)]">vs</span> {teamName(r.setup, "away")}
                </p>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {games.length ? games.map((g) => `${g.home}–${g.away}`).join(", ") : "No points scored"} · {r.rallyCount} rallies
                  {r.setup.venue ? ` · ${r.setup.venue}` : ""}
                </p>
              </Link>
            );
          })}
        </div>
      </section>
    </Shell>
  );
}
