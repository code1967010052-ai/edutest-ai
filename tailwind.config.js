/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        'card-soft': '0 10px 30px -6px rgba(30, 64, 175, 0.07), 0 2px 8px -2px rgba(30, 64, 175, 0.04)',
        'card-hover': '0 18px 38px -8px rgba(30, 64, 175, 0.13), 0 4px 12px -2px rgba(30, 64, 175, 0.06)',
        'cta-blue': '0 16px 32px -6px rgba(14, 102, 255, 0.38)',
        'nav-glow': '0 10px 26px -4px rgba(24, 132, 255, 0.62)',
      },
    },
  },
  plugins: [],
}
