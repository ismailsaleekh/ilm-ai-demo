"use client";

// Shared navigation bar for the authenticated (app) route group.
//
// Mobile-first: the links sit in a horizontal, wrap-friendly row that is
// usable down to small viewports. The current section is marked with
// `aria-current` for both accessibility and visible styling.

import Link from "next/link";
import { usePathname } from "next/navigation";

import { signOutAction } from "./actions";

const links = [
  { href: "/assistant", label: "Assistant" },
  { href: "/library", label: "Library" },
  { href: "/chat", label: "Chat" },
  { href: "/quiz", label: "Quiz" },
  { href: "/plan", label: "Plan" },
  { href: "/gaps", label: "Gaps" },
  { href: "/profile", label: "Profile" },
  { href: "/billing", label: "Billing" },
] as const;

export function AppNav() {
  const pathname = usePathname();

  return (
    <header className="border-b border-slate-200 bg-white">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-3"
      >
        <Link
          href="/library"
          className="text-base font-bold tracking-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          Ilm AI
        </Link>

        <ul className="flex flex-wrap items-center gap-x-1 gap-y-2">
          {links.map((link) => {
            const isActive =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "rounded-md bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                      : "rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                  }
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
          <li>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                Sign out
              </button>
            </form>
          </li>
        </ul>
      </nav>
    </header>
  );
}
