import { fail, json, ownerKey, requireViewer } from "@/lib/auth";
import { deleteMatch, getMatch } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Match not found", 404);
  try {
    const match = await getMatch(ownerKey(identity), id);
    if (!match) return fail("Match not found", 404);
    return json({ match });
  } catch (error) {
    console.error("get match failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not load match", 500);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("Match not found", 404);
  try {
    const deleted = await deleteMatch(ownerKey(identity), id);
    if (!deleted) return fail("Match not found", 404);
    return json({ ok: true });
  } catch (error) {
    console.error("delete match failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not delete match", 500);
  }
}
