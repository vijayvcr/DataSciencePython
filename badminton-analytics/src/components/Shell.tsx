"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

export function Shell({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  const [viewer, setViewer] = useState<{ name: string; simulated: boolean } | null>(null);

  useEffect(() => {
    api<{ name: string; simulated: boolean }>("/api/viewer")
      .then(setViewer)
      .catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 pb-12 pt-5 md:px-8">
      <header className="mb-6 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--court)] text-[var(--gold)]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
              <circle cx="12" cy="18" r="3.2" />
              <path d="M6 3h12l-3.5 11h-5z" />
            </svg>
          </span>
          <span className="display text-xl">Shuttlewise</span>
        </Link>
        <div className="flex items-center gap-3">
          {viewer ? (
            <span className="hidden text-right text-xs text-[var(--muted)] sm:block">
              {viewer.name}
              {viewer.simulated ? " · local preview" : ""}
            </span>
          ) : null}
          {action}
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
