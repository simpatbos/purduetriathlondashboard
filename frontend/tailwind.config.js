/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        purdue: {
          gold: "#CEB888",
          "gold-dark": "#9D7B2C",
          "gold-accent": "#C28E0E",
          "gold-soft": "#FDFBF5",
          black: "#0A0A0A",
          charcoal: "#1C1C1C",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
      },
    },
  },
  plugins: [],
};
