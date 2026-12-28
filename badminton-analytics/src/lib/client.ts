export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || (response.status === 401 ? "Sign in to use Shuttlewise" : "Request failed"));
  }
  return data;
}

export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

export const PLAYER_COLORS = {
  home0: "#f2b632",
  home1: "#ff7a45",
  away0: "#4cc3ff",
  away1: "#b48cff",
} as const;
