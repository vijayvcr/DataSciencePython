import { fail, json, ownerKey, requireViewer } from "@/lib/auth";
import { seedSampleIfEmpty } from "@/lib/sample";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const name = identity.name.trim() || "You";
    const self = await seedSampleIfEmpty(ownerKey(identity), name);
    return json({
      name,
      simulated: identity.simulated,
      self,
    });
  } catch (error) {
    console.error("me failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not load your profile", 500);
  }
}
