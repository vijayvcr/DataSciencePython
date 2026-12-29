import { fail, json, ownerKey, requireViewer } from "@/lib/auth";
import { clearSample } from "@/lib/store";

export const runtime = "nodejs";

export async function DELETE(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const removed = await clearSample(ownerKey(identity));
    return json({ removed });
  } catch (error) {
    console.error("clear sample failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not clear sample matches", 500);
  }
}
