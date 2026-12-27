"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { api } from "@/lib/client";
import type { MatchDetail, MatchFormat, Player } from "@/lib/types";

export default function NewMatchPage() {
  const router = useRouter();
  const [players, setPlayers] = useState<Player[]>([]);
  const [format, setFormat] = useState<MatchFormat>("singles");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ players: Player[] }>("/api/players")
      .then((data) => setPlayers(data.players.filter((player) => !player.isSelf)))
      .catch(() => undefined);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const games = [1, 2, 3]
      .map((game) => ({
        home: Number(form.get(`home${game}`)),
        away: Number(form.get(`away${game}`)),
      }))
      .filter((game, index) => index < 2 || (form.get("home3") !== "" && form.get("away3") !== ""));
    setSaving(true);
    setError("");
    try {
      const result = await api<{ match: MatchDetail }>("/api/matches", {
        method: "POST",
        body: JSON.stringify({
          playedAt: new Date(`${String(form.get("playedAt"))}T12:00:00`).toISOString(),
          format,
          venue: String(form.get("venue") ?? ""),
          notes: String(form.get("notes") ?? ""),
          durationMinutes: form.get("duration") ? Number(form.get("duration")) : null,
          partnerName: format === "doubles" ? String(form.get("partner") ?? "") : undefined,
          opponentNames:
            format === "doubles"
              ? [String(form.get("opponent1") ?? ""), String(form.get("opponent2") ?? "")]
              : [String(form.get("opponent1") ?? "")],
          games,
        }),
      });
      router.push(`/matches/${result.match.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save match");
    } finally {
      setSaving(false);
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <Shell>
      <h2 className="display mb-4 text-3xl">Log a finished match</h2>
      <form onSubmit={(event) => void onSubmit(event)} className="card space-y-4 p-5">
        <div className="flex gap-2">
          {(["singles", "doubles"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFormat(item)}
              className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${
                format === item ? "bg-[var(--court)] text-white" : "bg-[var(--paper)]"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        <label className="block text-sm">
          Date
          <input name="playedAt" type="date" required defaultValue={today} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
        </label>
        {format === "doubles" ? (
          <Field name="partner" label="Partner" list="roster" />
        ) : null}
        <Field name="opponent1" label={format === "doubles" ? "Opponent 1" : "Opponent"} list="roster" />
        {format === "doubles" ? <Field name="opponent2" label="Opponent 2" list="roster" /> : null}
        <datalist id="roster">
          {players.map((player) => (
            <option key={player.id} value={player.name} />
          ))}
        </datalist>
        <div className="grid gap-3 md:grid-cols-3">
          {[1, 2, 3].map((game) => (
            <fieldset key={game} className="rounded-2xl bg-[var(--paper)] p-3">
              <legend className="px-1 text-sm font-semibold">Game {game}{game === 3 ? " (if played)" : ""}</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input name={`home${game}`} type="number" min={0} max={30} required={game < 3} placeholder="You" className="rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
                <input name={`away${game}`} type="number" min={0} max={30} required={game < 3} placeholder="Them" className="rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
              </div>
            </fieldset>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field name="venue" label="Venue" required={false} />
          <label className="block text-sm">
            Duration (minutes)
            <input name="duration" type="number" min={1} max={240} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
          </label>
        </div>
        <label className="block text-sm">
          Notes
          <textarea name="notes" rows={3} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2" />
        </label>
        {error ? <p className="text-sm text-[var(--loss)]">{error}</p> : null}
        <button type="submit" disabled={saving} className="rounded-full bg-[var(--court)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? "Saving…" : "Save match"}
        </button>
      </form>
    </Shell>
  );
}

function Field({
  name,
  label,
  list,
  required = true,
}: {
  name: string;
  label: string;
  list?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      {label}
      <input
        name={name}
        list={list}
        required={required}
        className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2"
      />
    </label>
  );
}
