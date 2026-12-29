import { fail, json, ownerKey, readJson, requireViewer } from "@/lib/auth";
import { seedSampleIfEmpty } from "@/lib/sample";
import { createMatch, listMatches } from "@/lib/store";
import { parseMatchInput } from "@/lib/validate";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const owner = ownerKey(identity);
    await seedSampleIfEmpty(owner, identity.name.trim() || "You");
    return json({ matches: await listMatches(owner) });
  } catch (error) {
    console.error("list matches failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not load matches", 500);
  }
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const owner = ownerKey(identity);
    const self = await seedSampleIfEmpty(owner, identity.name.trim() || "You");
    const input = parseMatchInput(await readJson(request));
    const match = await createMatch(owner, self, input, false);
    return json({ match }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save match";
    const status = message.startsWith("Could not") ? 500 : 400;
    if (status === 500) console.error("save match failed", message);
    return fail(status === 500 ? "Could not save match" : message, status);
  }
}
