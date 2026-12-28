import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";

export async function requireViewer(request: Request): Promise<VerifiedIdentity | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const site = request.headers.get("sec-fetch-site");
    const origin = request.headers.get("origin");
    const allowed = site ? site === "same-origin" || site === "none" : Boolean(origin && origin !== "null");
    if (!allowed) return fail("Cross-site requests are not allowed", 403);
  }
  return identity;
}

export function ownerKey(identity: VerifiedIdentity): string {
  return identity.stage === "preview" ? `${identity.sub}:preview` : identity.sub;
}

export function viewerLabel(identity: VerifiedIdentity): string {
  if (identity.kind === "key") return identity.name.trim() || "API key";
  return identity.name.trim() || "You";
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

export class InputError extends Error {}

export async function readJson(request: Request, maxBytes = 1_500_000): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > maxBytes) throw new InputError("Request is too large");
  const text = await request.text();
  if (text.length > maxBytes) throw new InputError("Request is too large");
  try {
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch {
    throw new InputError("Request body must be JSON");
  }
}

export function handleError(error: unknown, fallback: string): Response {
  if (error instanceof InputError) return fail(error.message, 400);
  console.error(fallback, error instanceof Error ? error.message : "unknown");
  return fail(fallback, 500);
}
