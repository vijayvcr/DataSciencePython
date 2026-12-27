import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";

export async function requireViewer(request: Request): Promise<VerifiedIdentity | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return identity;
}

export function ownerKey(identity: VerifiedIdentity): string {
  return identity.stage === "preview" ? `${identity.sub}:preview` : identity.sub;
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function fail(message: string, status: number): Response {
  return json({ error: message }, status);
}

export async function readJson(request: Request, maxBytes = 80_000): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > maxBytes) {
    throw new Error("Request is too large");
  }
  const text = await request.text();
  if (text.length > maxBytes) throw new Error("Request is too large");
  if (text.trim() === "") return {};
  return JSON.parse(text) as unknown;
}
