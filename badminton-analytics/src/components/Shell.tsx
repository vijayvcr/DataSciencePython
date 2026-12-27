"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/play", label: "Play" },
  { href: "/matches", label: "Matches" },
  { href: "/players", label: "Players" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [name, setName] = useState("You");
  const [simulated, setSimulated] = useState(false);

  useEffect(() => {
    api<{ name: string; simulated: boolean }>("/api/me")
      .then((data) => {
        setName(data.name);
        setSimulated(data.simulated);
      })
      .catch(() => undefined);
  }, []);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 pb-24 pt-5 md:px-8 md:pb-10">
      <header className="mb-6 flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--court)]">Shuttlewise</p>
          <h1 className="display mt-1 text-3xl leading-none md:text-4xl">Badminton analytics</h1>
        </div>
        <div className="text-right text-sm text-[var(--muted)]">
          <p className="font-medium text-[var(--ink)]">{name}</p>
          {simulated ? <p>Local preview viewer</p> : null}
        </div>
      </header>

      <nav className="mb-6 hidden gap-2 md:flex">
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                active ? "bg-[var(--court)] !text-white" : "bg-white/70 text-[var(--ink)]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        <Link
          href="/matches/new"
          className="ml-auto rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-semibold text-[var(--court-deep)]"
        >
          Log match
        </Link>
      </nav>

      <main className="flex-1">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--line)] bg-[rgba(255,253,248,0.94)] px-3 py-2 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-2xl px-2 py-2 text-center text-xs font-semibold ${
                  active ? "bg-[var(--court)] !text-white" : "text-[var(--muted)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
