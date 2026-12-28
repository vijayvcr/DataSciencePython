"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Heatmap } from "@/components/Heatmap";
import { Scoreboard } from "@/components/Scoreboard";
import { Shell } from "@/components/Shell";
import { videoDuration } from "@/lib/analyzeVideo";
import { PLAYER_COLORS, api, clock, formatDate, pct } from "@/lib/client";
import { COURT_LENGTH, COURT_WIDTH, NET_Y, courtLines } from "@/lib/court";
import { insights, rallyLength, scoreStats } from "@/lib/insights";
import { SHOT_KINDS, playerName, teamName, type PointEvent, type Recording } from "@/lib/model";
import { playersFor, type PlayerId, type Side } from "@/lib/scoring";
import { deleteVideo, getVideo, putChunk } from "@/lib/videoStore";

const SHOT_LABELS = { overhead: "Overhead", drive: "Drive", underarm: "Underarm", net: "Net" };

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [rec, setRec] = useState<Recording | null>(null);
  const [error, setError] = useState("");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoExt, setVideoExt] = useState("webm");
  const [videoChecked, setVideoChecked] = useState(false);
  const [time, setTime] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);

  useEffect(() => {
    api<{ recording: Recording }>(`/api/recordings/${id}`)
      .then((d) => setRec(d.recording))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load the report"));
  }, [id]);

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    getVideo(id)
      .catch(() => null)
      .then((blob) => {
        if (cancelled) return;
        if (blob) {
          url = URL.createObjectURL(blob);
          setVideoUrl(url);
          setVideoExt(blob.type.includes("mp4") ? "mp4" : "webm");
        }
        setVideoChecked(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  const stats = useMemo(() => (rec ? scoreStats(rec.setup, rec.points, rec.analysis) : null), [rec]);
  const notes = useMemo(() => (rec ? insights(rec.setup, rec.points, rec.analysis) : []), [rec]);

  if (!rec || !stats) {
    return (
      <Shell>
        {error ? <p className="card p-4 text-[var(--loss)]">{error}</p> : <p className="text-[var(--muted)]">Loading report…</p>}
      </Shell>
    );
  }

  const { setup, analysis } = rec;
  const { score, linked, teams } = stats;
  const ids = playersFor(setup.format);
  const rallies = analysis.rallies;
  const avgLen = rallies.length ? rallies.reduce((s, r) => s + rallyLength(r), 0) / rallies.length : 0;
  const longest = rallies.reduce<(typeof rallies)[number] | null>((best, r) => (!best || rallyLength(r) > rallyLength(best) ? r : best), null);
  const totalHits = rallies.reduce((s, r) => s + r.hits.length, 0);
  const autoCount = rec.points.filter((p) => p.source === "auto").length;
  const lowTracking = analysis.players.filter((p) => p.tracked < 0.3);

  function play(start: number, end: number) {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, start - 0.5);
    stopAt.current = end + 1;
    void v.play();
    v.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function savePoints(points: PointEvent[]) {
    setSaving(true);
    setError("");
    try {
      const d = await api<{ recording: Recording }>(`/api/recordings/${id}`, { method: "PATCH", body: JSON.stringify({ points }) });
      setRec(d.recording);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the score");
    } finally {
      setSaving(false);
    }
  }

  function setWinner(index: number | null, t: number, winner: Side | null) {
    const next = [...rec!.points];
    if (index !== null) {
      if (winner) next[index] = { t: next[index].t, winner, source: "manual" };
      else next.splice(index, 1);
    } else if (winner) next.push({ t: Math.round((t + 0.5) * 100) / 100, winner, source: "manual" });
    void savePoints(next.sort((a, b) => a.t - b.t));
  }

  async function attach(file: File) {
    await deleteVideo(id);
    await putChunk(id, 0, file);
    setVideoUrl(URL.createObjectURL(file));
    setVideoExt(file.type.includes("mp4") ? "mp4" : "webm");
  }

  async function remove() {
    try {
      await api(`/api/recordings/${id}`, { method: "DELETE" });
      await deleteVideo(id).catch(() => undefined);
      router.push("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the recording");
    }
  }

  const momentum: number[] = [0];
  score.points.reduce((acc, p) => {
    const v = acc + (p.winner === "home" ? 1 : -1);
    momentum.push(v);
    return v;
  }, 0);
  const mMax = Math.max(2, ...momentum.map(Math.abs));

  return (
    <Shell action={<Link href="/record" className="btn btn-gold">New match</Link>}>
      <div className="space-y-5">
        <div>
          <p className="eyebrow">
            {formatDate(rec.playedAt)} · {setup.format} · {setup.rules}-point games · {clock(analysis.duration)}
            {setup.venue ? ` · ${setup.venue}` : ""}
          </p>
          <h1 className="display mt-1 text-3xl md:text-4xl">
            {teamName(setup, "home")} <span className="text-[var(--muted)]">vs</span> {teamName(setup, "away")}
          </h1>
        </div>
        {error ? <p className="card p-4 text-[var(--loss)]">{error}</p> : null}

        <section className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
          <div className="card overflow-hidden">
            {videoUrl ? (
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                playsInline
                className="max-h-[65vh] w-full bg-black"
                onLoadedMetadata={(e) => {
                  if (!Number.isFinite(e.currentTarget.duration)) void videoDuration(e.currentTarget);
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setTime(t);
                  if (stopAt.current !== null && t >= stopAt.current) {
                    stopAt.current = null;
                    e.currentTarget.pause();
                  }
                }}
              />
            ) : videoChecked ? (
              <div className="p-6 text-sm">
                <p className="font-semibold">The video for this match is not on this device.</p>
                <p className="mt-1 text-[var(--muted)]">Recordings stay on the device that made them. Attach the video to replay rallies here.</p>
                <input type="file" accept="video/*" className="input" onChange={(e) => e.target.files?.[0] && void attach(e.target.files[0])} />
              </div>
            ) : (
              <div className="aspect-video bg-black/80" />
            )}
            <div className="flex items-center justify-between gap-3 p-3 text-xs text-[var(--muted)]">
              <span>
                Analyzed {analysis.frames} frames{analysis.hasAudio ? " and audio" : ""}
                {analysis.usedPose ? " with body pose" : ""}
              </span>
              {videoUrl ? (
                <a href={videoUrl} download={`shuttlewise-${rec.id}.${videoExt}`} className="font-semibold text-[var(--court)]">
                  Download video
                </a>
              ) : null}
            </div>
          </div>
          <div className="space-y-4">
            <div className="court-grid rounded-3xl bg-[var(--court-deep)] p-5 text-white">
              <Scoreboard setup={setup} state={score} compact />
            </div>
            <MiniCourt rec={rec} time={time} />
          </div>
        </section>

        {lowTracking.length > 0 ? (
          <p className="card p-4 text-sm">
            {lowTracking.map((p) => playerName(setup, p.player)).join(", ")} could only be tracked for part of the recording. A steady camera
            behind the baseline with the whole court in view gives the best results.
          </p>
        ) : null}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Rallies" value={String(rallies.length)} hint={`${rec.points.length} scored`} />
          <Stat label="Average rally" value={`${avgLen.toFixed(1)}s`} hint={`${rallies.length ? (totalHits / rallies.length).toFixed(1) : 0} hits per rally`} />
          <Stat label="Longest rally" value={longest ? `${rallyLength(longest).toFixed(1)}s` : "—"} hint={longest ? `at ${clock(longest.start)}` : ""} />
          <Stat label="Shots detected" value={String(totalHits)} hint={analysis.hasAudio ? "from sound and pose" : "from player pose"} />
        </section>

        {notes.length > 0 ? (
          <section className="card p-5">
            <h2 className="display text-2xl">Takeaways</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {notes.map((n) => (
                <li key={n} className="flex gap-2">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--gold)]" />
                  {n}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="card p-5">
          <h2 className="display text-2xl">Scoring</h2>
          {score.points.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--muted)]">No points yet. Choose the winner of each rally below.</p>
          ) : (
            <>
              <svg viewBox="0 0 600 120" className="mt-3 h-32 w-full" preserveAspectRatio="none" role="img" aria-label="Momentum">
                <line x1="0" y1="60" x2="600" y2="60" stroke="#d7cfc0" />
                <polyline
                  fill="none"
                  stroke="#0d4a36"
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                  points={momentum.map((v, i) => `${(i / Math.max(1, momentum.length - 1)) * 600},${60 - (v / mMax) * 55}`).join(" ")}
                />
              </svg>
              <p className="text-xs text-[var(--muted)]">Momentum: above the line means {teamName(setup, "home")} is ahead on points.</p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-[var(--muted)]">
                    <tr>
                      <th className="py-2 pr-3 font-medium" />
                      {teams.map((t) => (
                        <th key={t.side} className="py-2 pr-3 font-medium">
                          {teamName(setup, t.side)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ["Points won", (t: (typeof teams)[number]) => String(t.won)],
                        ["Won on serve", (t: (typeof teams)[number]) => ratio(t.serveWon, t.servePlayed)],
                        ["Won receiving", (t: (typeof teams)[number]) => ratio(t.receiveWon, t.receivePlayed)],
                        ["Short rallies (<5s)", (t: (typeof teams)[number]) => ratio(...t.short)],
                        ["Medium rallies (5–12s)", (t: (typeof teams)[number]) => ratio(...t.medium)],
                        ["Long rallies (12s+)", (t: (typeof teams)[number]) => ratio(...t.long)],
                        ["Longest run", (t: (typeof teams)[number]) => String(t.longestRun)],
                      ] as const
                    ).map(([label, fn]) => (
                      <tr key={label} className="border-t border-[var(--line)]">
                        <td className="py-2 pr-3 text-[var(--muted)]">{label}</td>
                        {teams.map((t) => (
                          <td key={t.side} className="py-2 pr-3 font-medium">
                            {fn(t)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <section>
          <h2 className="display mb-3 text-2xl">Players</h2>
          <div className={`grid gap-4 ${ids.length === 4 ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-2"}`}>
            {analysis.players.map((p) => {
              const hits = rallies.flatMap((r) => r.hits).filter((h) => h.player === p.player);
              const maxMove = Math.max(1, ...p.movement);
              return (
                <div key={p.player} className="card p-4">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ background: PLAYER_COLORS[p.player] }} />
                    <h3 className="truncate font-semibold">{playerName(setup, p.player)}</h3>
                    <span className="ml-auto text-xs text-[var(--muted)]">tracked {pct(p.tracked)}</span>
                  </div>
                  <div className="mx-auto mt-3 max-w-[220px]">
                    <Heatmap player={p.player} values={p.heatmap} hits={hits} />
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <Mini label="Distance" value={`${Math.round(p.distance)} m`} />
                    <Mini label="Avg speed" value={`${p.avgSpeed.toFixed(1)} m/s`} />
                    <Mini label="Top speed" value={`${p.topSpeed.toFixed(1)} m/s`} />
                  </dl>
                  <div className="mt-4 space-y-1.5">
                    <Bar label="Front" value={p.front} color={PLAYER_COLORS[p.player]} />
                    <Bar label="Middle" value={p.mid} color={PLAYER_COLORS[p.player]} />
                    <Bar label="Back" value={p.back} color={PLAYER_COLORS[p.player]} />
                  </div>
                  <p className="mt-4 text-sm font-semibold">{p.hits} shots</p>
                  <div className="mt-1.5 space-y-1.5">
                    {SHOT_KINDS.map((k) => (
                      <Bar key={k} label={SHOT_LABELS[k]} value={p.hits ? p.shots[k] / p.hits : 0} color="#0d4a36" text={String(p.shots[k])} />
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-[var(--muted)]">
                    Recovery: {p.recovery === null ? "—" : `${p.recovery.toFixed(1)} m from base 1s after hitting`}
                  </p>
                  <div className="mt-3 flex h-10 items-end gap-0.5" aria-label="Movement over time">
                    {p.movement.map((m, i) => (
                      <div key={i} className="flex-1 rounded-t bg-[var(--court)]/70" style={{ height: `${Math.max(4, (m / maxMove) * 100)}%` }} />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">Movement over the recording</p>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-[var(--muted)]">Heatmaps show each player&apos;s half with the net at the top. White dots mark where they hit.</p>
        </section>

        {analysis.pairs.length > 0 ? (
          <section className="grid gap-4 md:grid-cols-2">
            {analysis.pairs.map((pair) => {
              const a = analysis.players.find((p) => p.player === `${pair.side}0`);
              const b = analysis.players.find((p) => p.player === `${pair.side}1`);
              const total = (a?.hits ?? 0) + (b?.hits ?? 0);
              return (
                <div key={pair.side} className="card p-5">
                  <p className="eyebrow">Doubles pairing</p>
                  <h3 className="mt-1 font-semibold">{teamName(setup, pair.side)}</h3>
                  <div className="mt-3 space-y-1.5">
                    <Bar label="Front–back" value={pair.attack} color="#0d4a36" />
                    <Bar label="Side by side" value={pair.defence} color="#d7a441" />
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-2 text-center">
                    <Mini label="Spacing" value={`${pair.spacing.toFixed(1)} m`} />
                    <Mini label="Shared coverage" value={pct(pair.overlap)} />
                  </dl>
                  {a && b ? (
                    <div className="mt-4 text-sm">
                      <p className="font-semibold">Shot share</p>
                      <div className="mt-1.5 flex h-3 overflow-hidden rounded-full bg-[var(--paper)]">
                        <div style={{ width: `${total ? (a.hits / total) * 100 : 50}%`, background: PLAYER_COLORS[a.player] }} />
                        <div className="flex-1" style={{ background: PLAYER_COLORS[b.player] }} />
                      </div>
                      <div className="mt-1 flex justify-between text-xs text-[var(--muted)]">
                        <span>
                          {playerName(setup, a.player)} {total ? pct(a.hits / total) : "—"}
                        </span>
                        <span>
                          {playerName(setup, b.player)} {total ? pct(b.hits / total) : "—"}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>
        ) : null}

        <section className="card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="display text-2xl">Rallies</h2>
            {autoCount > 0 ? <p className="text-sm text-[var(--muted)]">{autoCount === 1 ? "1 point was" : `${autoCount} points were`} estimated automatically. Check and correct them here.</p> : null}
          </div>
          {linked.length === 0 ? <p className="mt-2 text-sm text-[var(--muted)]">No rallies were detected in this recording.</p> : null}
          <ol className="mt-3 divide-y divide-[var(--line)]">
            {linked.map(({ rally, point, pointIndex }, i) => {
              const scored = pointIndex !== null ? score.points[pointIndex] : undefined;
              return (
                <li key={i} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <button type="button" disabled={!videoUrl} onClick={() => play(rally.start, rally.end)} className="btn btn-ghost px-3 py-1.5 text-xs">
                    ▶ {clock(rally.start)}
                  </button>
                  <div className="min-w-[10rem] flex-1">
                    <p className="font-medium">
                      Rally {i + 1} · {rallyLength(rally).toFixed(1)}s · {rally.hits.length} hits
                      {scored ? <span className="text-[var(--muted)]"> · G{scored.game} {scored.home}–{scored.away}</span> : null}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-0.5">
                      {rally.hits.slice(0, 40).map((h, j) => (
                        <span key={j} title={h.player ? `${playerName(setup, h.player)} · ${h.kind}` : "Hit"} className="h-2 w-2 rounded-full" style={{ background: h.player ? PLAYER_COLORS[h.player] : "#ccc" }} />
                      ))}
                    </div>
                    {point?.source === "auto" ? <p className="mt-1 text-xs text-amber-700">Estimated{rally.reason ? `: ${rally.reason.toLowerCase()}` : ""}</p> : null}
                  </div>
                  {point?.source === "auto" ? (
                    <button type="button" disabled={saving} className="text-xs font-semibold text-[var(--court)]" onClick={() => setWinner(pointIndex, rally.end, point.winner)}>
                      Confirm
                    </button>
                  ) : null}
                  <select
                    aria-label={`Winner of rally ${i + 1}`}
                    disabled={saving}
                    value={point?.winner ?? ""}
                    onChange={(e) => setWinner(pointIndex, rally.end, (e.target.value || null) as Side | null)}
                    className="max-w-[14rem] rounded-xl border border-[var(--line)] bg-white px-2 py-1.5 text-sm"
                  >
                    <option value="">Not scored</option>
                    <option value="home">{teamName(setup, "home")}</option>
                    <option value="away">{teamName(setup, "away")}</option>
                  </select>
                </li>
              );
            })}
          </ol>
        </section>

        <div className="flex items-center gap-3">
          {confirmDelete ? (
            <>
              <button type="button" className="btn bg-[var(--loss)]" onClick={() => void remove()}>
                Delete permanently
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="text-sm font-semibold text-[var(--loss)]" onClick={() => setConfirmDelete(true)}>
              Delete match
            </button>
          )}
        </div>
      </div>
    </Shell>
  );
}

function ratio(a: number, b: number) {
  return b ? `${Math.round((a / b) * 100)}% (${a}/${b})` : "—";
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="card p-4">
      <p className="eyebrow">{label}</p>
      <p className="display mt-1 text-3xl">{value}</p>
      <p className="text-xs text-[var(--muted)]">{hint}</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[var(--paper)] p-2">
      <dd className="text-sm font-semibold">{value}</dd>
      <dt className="text-[11px] text-[var(--muted)]">{label}</dt>
    </div>
  );
}

function Bar({ label, value, color, text }: { label: string; value: number; color: string; text?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-20 shrink-0 text-[var(--muted)]">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--paper)]">
        <div className="h-full rounded-full" style={{ width: `${Math.round(value * 100)}%`, background: color }} />
      </div>
      <span className="w-9 text-right tabular-nums">{text ?? pct(value)}</span>
    </div>
  );
}

function MiniCourt({ rec, time }: { rec: Recording; time: number }) {
  const s = 16;
  const X = (x: number) => x * s;
  const Y = (y: number) => (COURT_LENGTH - y) * s;
  const tracks = rec.analysis.tracks;
  return (
    <div className="card p-4">
      <p className="eyebrow mb-2">Positions at {clock(time)}</p>
      <svg viewBox={`-10 -10 ${COURT_WIDTH * s + 20} ${COURT_LENGTH * s + 20}`} className="mx-auto h-64" role="img" aria-label="Player positions">
        <rect width={COURT_WIDTH * s} height={COURT_LENGTH * s} fill="#0d4a36" />
        {courtLines().map(([a, b], i) => (
          <line key={i} x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke="white" strokeOpacity="0.5" strokeWidth="0.8" />
        ))}
        <line x1={-4} y1={Y(NET_Y)} x2={COURT_WIDTH * s + 4} y2={Y(NET_Y)} stroke="white" strokeWidth="2" />
        {(Object.entries(tracks) as [PlayerId, [number, number, number][]][]).map(([pid, track]) => {
          const trail = track.filter((p) => p[0] <= time && p[0] >= time - 4);
          const last = trail[trail.length - 1] ?? (time === 0 ? track[0] : undefined);
          if (!last) return null;
          return (
            <g key={pid}>
              <polyline points={trail.map((p) => `${X(p[1])},${Y(p[2])}`).join(" ")} fill="none" stroke={PLAYER_COLORS[pid]} strokeOpacity="0.6" strokeWidth="1.5" />
              <circle cx={X(last[1])} cy={Y(last[2])} r="5" fill={PLAYER_COLORS[pid]} stroke="white" strokeWidth="1.2" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
