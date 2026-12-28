import { json, requireViewer, viewerLabel } from "@/lib/auth";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  return json({ name: viewerLabel(identity), simulated: identity.simulated });
}
