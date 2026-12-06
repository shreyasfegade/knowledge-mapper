import type { Config } from "tailwindcss";

/**
 * Tailwind is used for layout only — every colour in this app comes from the
 * CSS custom properties in app/globals.css and the canvas palette in
 * lib/palette.ts.
 *
 * The previous `theme.extend` block declared a surface/accent/edge colour scale
 * and three keyframes that nothing referenced. Worse, its `animation: fade-in`
 * entry generated a `.animate-fade-in` utility that collided with the
 * hand-written class of the same name in globals.css.
 */
const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
