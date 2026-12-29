import { fail, json, ownerKey, readJson, requireViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { seedSampleIfEmpty } from "@/lib/sample";
import { listPlayers } from "@/lib/store";
import { cleanName } from "@/lib/validate";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const owner = ownerKey(identity);
    await seedSampleIfEmpty(owner, identity.name.trim() || "You");
    return json({ players: await listPlayers(owner) });
  } catch (error) {
    console.error("list players failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not load players", 500);
  }
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const owner = ownerKey(identity);
    await seedSampleIfEmpty(owner, identity.name.trim() || "You");
    const body = (await readJson(request)) as { name?: unknown };
    const name = cleanName(body.name);
    const existing = await sql<{ id: string }>(
      "select id from players where owner = $1 and lower(name) = lower($2)",
      [owner, name],
    );
    if (existing[0]) return fail("That player is already on your roster", 409);
    const id = randomUUID();
    await sql("insert into players (id, owner, name, is_self) values ($1, $2, $3, false)", [id, owner, name]);
    return json({ player: { id, name, isSelf: false } }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not add player";
    const status = message.includes("character") || message.includes("required") ? 400 : 500;
    if (status === 500) console.error("add player failed", message);
    return fail(status === 500 ? "Could not add player" : message, status);
  }
}
