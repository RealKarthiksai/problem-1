"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { IconMoon, IconSun } from "@/components/Icons";
import { useAppTheme } from "@/components/ThemeProvider";

export function AppShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useAppTheme();

  return (
    <>
      <header className="app-header">
        <div className="header-left">
          <Link href="/chat" className="brand-link" aria-label="KLH University AI Assistant home">
            <span className="brand-logo-wrap">
              <img
                src="/klh-logo.png"
                alt="KLH University"
                className="brand-logo-img"
              />
            </span>
            <span className="brand-tag">AI · Y25</span>
          </Link>
        </div>

        <div className="header-right">
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={toggleTheme}
            title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
            aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
          >
            {theme === "light" ? <IconMoon size={15} /> : <IconSun size={15} />}
          </button>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
