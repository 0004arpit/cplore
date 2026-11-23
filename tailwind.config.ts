import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        surface: "var(--surface)",
        border: "var(--border)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
        },
        text: "var(--text)",
        muted: "var(--muted)",
        status: {
          green: "var(--status-green)",
          gold: "var(--status-gold)",
          red: "var(--status-red)",
          sky: "var(--status-sky)",
        },
      },
    },
  },
  plugins: [],
};

export default config;

