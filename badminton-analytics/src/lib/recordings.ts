import { randomUUID } from "node:crypto";
import { sql } from "./db";
import type { Analysis, MatchSetup, PointEvent, Recording, RecordingSummary } from "./model";

type Row = {
  id: string;
  played_at: string | Date;
  duration_seconds: number;
  setup: MatchSetup;
  points: PointEvent[];
  analysis: Analysis;
  rally_count?: number;
};

const iso = (v: string | Date) => new Date(v).toISOString();

function toRecording(r: Row): Recording {
  return {
    id: r.id,
    playedAt: iso(r.played_at),
    durationSeconds: Number(r.duration_seconds),
    setup: r.setup,
    points: r.points,
    analysis: r.analysis,
  };
}

export async function listRecordings(owner: string): Promise<RecordingSummary[]> {
  const rows = await sql<Row>(
    `select id, played_at, duration_seconds, setup, points, jsonb_array_length(analysis->'rallies') as rally_count
     from recordings where owner = $1 order by played_at desc limit 100`,
    [owner],
  );
  return rows.map((r) => ({
    id: r.id,
    playedAt: iso(r.played_at),
    durationSeconds: Number(r.duration_seconds),
    setup: r.setup,
    points: r.points,
    rallyCount: Number(r.rally_count ?? 0),
  }));
}

export async function getRecording(owner: string, id: string): Promise<Recording | null> {
  const rows = await sql<Row>("select * from recordings where owner = $1 and id = $2", [owner, id]);
  return rows[0] ? toRecording(rows[0]) : null;
}

export async function countRecordings(owner: string): Promise<number> {
  const rows = await sql<{ n: number }>("select count(*)::int as n from recordings where owner = $1", [owner]);
  return Number(rows[0]?.n ?? 0);
}

export async function createRecording(
  owner: string,
  input: { playedAt: string; setup: MatchSetup; points: PointEvent[]; analysis: Analysis },
): Promise<Recording> {
  const rows = await sql<Row>(
    `insert into recordings (id, owner, played_at, format, setup, points, analysis, duration_seconds)
     values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8) returning *`,
    [
      randomUUID(),
      owner,
      input.playedAt,
      input.setup.format,
      JSON.stringify(input.setup),
      JSON.stringify(input.points),
      JSON.stringify(input.analysis),
      input.analysis.duration,
    ],
  );
  return toRecording(rows[0]);
}

export async function updatePoints(owner: string, id: string, points: PointEvent[]): Promise<Recording | null> {
  const rows = await sql<Row>(
    "update recordings set points = $3::jsonb, updated_at = now() where owner = $1 and id = $2 returning *",
    [owner, id, JSON.stringify(points)],
  );
  return rows[0] ? toRecording(rows[0]) : null;
}

export async function deleteRecording(owner: string, id: string): Promise<boolean> {
  const rows = await sql("delete from recordings where owner = $1 and id = $2 returning id", [owner, id]);
  return rows.length > 0;
}
