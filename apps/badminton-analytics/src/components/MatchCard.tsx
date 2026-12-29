import Link from "next/link";
import { formatDate, scoreline } from "@/lib/client";
import type { MatchSummary } from "@/lib/types";

export function MatchCard({ match }: { match: MatchSummary }) {
  const opponents = match.awayPlayers.map((player) => player.name).join(" / ");
  const partner = match.homePlayers.find((player) => !player.isSelf)?.name;
  return (
    <Link href={`/matches/${match.id}`} className="card block p-4 transition hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
            {formatDate(match.playedAt)} · {match.format}
          </p>
          <h3 className="mt-1 text-lg font-semibold">vs {opponents}</h3>
          <p className="text-sm text-[var(--muted)]">
            {partner ? `With ${partner}` : "Singles"}
            {match.venue ? ` · ${match.venue}` : ""}
            {match.isSample ? " · Sample" : ""}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-sm font-semibold ${
            match.result === "win" ? "bg-emerald-100 text-[var(--win)]" : "bg-red-100 text-[var(--loss)]"
          }`}
        >
          {match.homeGames}–{match.awayGames}
        </span>
      </div>
      <p className="mt-3 font-medium tracking-wide">{scoreline(match.games)}</p>
    </Link>
  );
}
