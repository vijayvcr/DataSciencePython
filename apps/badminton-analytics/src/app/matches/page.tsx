"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MatchCard } from "@/components/MatchCard";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/client";
import type { MatchSummary } from "@/lib/types";

export default function MatchesPage() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [filter, setFilter] = useState<"all" | "singles" | "doubles" | "win" | "loss">("all");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ matches: MatchSummary[] }>("/api/matches")
      .then((data) => setMatches(data.matches))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load matches"));
  }, []);

  const visible = useMemo(() => {
    return matches.filter((match) => {
      if (filter === "singles" || filter === "doubles") return match.format === filter;
      if (filter === "win" || filter === "loss") return match.result === filter;
      return true;
    });
  }, [matches, filter]);

  return (
    <Shell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-3xl">Match log</h2>
        <Link href="/matches/new" className="rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-semibold text-[var(--court-deep)]">
          Log match
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "singles", "doubles", "win", "loss"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setFilter(item)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium capitalize ${
              filter === item ? "bg-[var(--court)] text-white" : "bg-white/80"
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      {error ? <p className="card p-4 text-[var(--loss)]">{error}</p> : null}
      {visible.length === 0 && !error ? (
        <p className="card p-6 text-[var(--muted)]">No matches in this view yet.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((match) => (
            <MatchCard key={match.id} match={match} />
          ))}
        </div>
      )}
    </Shell>
  );
}
