"use client";

import React, { useEffect, useState } from "react";

export function ThemeToggle() {
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("cplore_theme");
      if (saved === "light") {
        setIsDark(false);
        document.documentElement.classList.remove("dark");
      } else {
        setIsDark(true);
        document.documentElement.classList.add("dark");
      }
    } catch {
      // localStorage disabled or unavailable
    }
  }, []);

  const toggle = () => {
    const next = !isDark;
    setIsDark(next);
    try {
      if (next) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("cplore_theme", "dark");
      } else {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("cplore_theme", "light");
      }
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <button
      onClick={toggle}
      type="button"
      title={isDark ? "Switch to Light Theme" : "Switch to Dark Theme"}
      aria-label="Toggle theme"
      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--background)] text-[var(--text)] transition-colors text-xs font-medium flex items-center gap-1.5 cursor-pointer"
    >
      <span>{isDark ? "🌙 Dark" : "☀️ Light"}</span>
    </button>
  );
}
