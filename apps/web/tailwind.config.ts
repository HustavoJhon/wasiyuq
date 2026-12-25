import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: { DEFAULT: "1.25rem", lg: "2rem" }, screens: { sm: "640px", md: "768px", lg: "1024px", xl: "1200px" } },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
        secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
        destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
        muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
        accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
        card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
        success: { DEFAULT: "hsl(var(--success))", foreground: "hsl(var(--success-foreground))" },
        warning: { DEFAULT: "hsl(var(--warning))", foreground: "hsl(var(--warning-foreground))" },
      },
      borderRadius: { xl: "calc(var(--radius) + 6px)", lg: "var(--radius)", md: "calc(var(--radius) - 4px)", sm: "calc(var(--radius) - 6px)" },
      fontFamily: { sans: ["Inter Variable", "ui-sans-serif", "system-ui", "sans-serif"] },
      fontSize: {
        // Large titles: tighter tracking as size grows.
        display: ["clamp(2.25rem, 1.6rem + 2.6vw, 3.5rem)", { lineHeight: "1.06", letterSpacing: "-0.035em", fontWeight: "650" }],
        title: ["clamp(1.625rem, 1.4rem + 0.9vw, 2.125rem)", { lineHeight: "1.15", letterSpacing: "-0.025em", fontWeight: "650" }],
      },
      boxShadow: {
        soft: "0 1px 2px hsl(150 15% 10% / 0.04), 0 8px 24px -12px hsl(150 15% 10% / 0.12)",
        lift: "0 2px 4px hsl(150 15% 10% / 0.04), 0 24px 48px -20px hsl(150 15% 10% / 0.22)",
      },
      transitionTimingFunction: { DEFAULT: "cubic-bezier(0.25, 0.1, 0.25, 1)", spring: "cubic-bezier(0.32, 0.72, 0, 1)" },
      keyframes: {
        "fade-in": { from: { opacity: "0" } },
        "sheet-up": { from: { transform: "translateY(100%)" } },
        "pop-in": { from: { opacity: "0", transform: "translate(-50%, -48%) scale(0.97)" } },
      },
      animation: {
        "fade-in": "fade-in 200ms ease-out",
        "sheet-up": "sheet-up 320ms cubic-bezier(0.32, 0.72, 0, 1)",
        "pop-in": "pop-in 200ms cubic-bezier(0.32, 0.72, 0, 1)",
      },
    },
  },
  plugins: [],
} satisfies Config;
