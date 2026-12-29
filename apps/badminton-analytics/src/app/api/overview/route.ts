import { buildOverview } from "@/lib/analytics";
import { fail, json, ownerKey, requireViewer } from "@/lib/auth";
import { seedSampleIfEmpty } from "@/lib/sample";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  try {
    const owner = ownerKey(identity);
    const name = identity.name.trim() || "You";
    await seedSampleIfEmpty(owner, name);
    return json(await buildOverview(owner, name, identity.simulated));
  } catch (error) {
    console.error("overview failed", error instanceof Error ? error.message : "unknown");
    return fail("Could not load analytics", 500);
  }
}
