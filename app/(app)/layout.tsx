// Layout for the authenticated (app) route group.
//
// Every protected page (/library, /profile, /billing) renders inside this
// shell so they are mutually reachable through a single shared nav bar that
// also carries the sign-out control. A skip link keeps keyboard navigation
// fast past the nav.

import { AppNav } from "./nav";

export default function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#app-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-slate-900 focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>
      <AppNav />
      <div id="app-content" className="flex-1">
        {children}
      </div>
    </div>
  );
}
