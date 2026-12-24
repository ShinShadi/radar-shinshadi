/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './assets/js/**/*.js'],
  theme: {
    extend: {
      colors: {
        volt: '#CCFF00',
        obsidian: '#060709',
        carbon: '#0D1016',
        panel: '#121620',
        crimson: '#FF2A4B',
        signal: '#00E5FF',
        synth: '#C026FF',
        ceramic: '#F2F3EE',
      },
      fontFamily: {
        sans: ['Cairo', 'Space Grotesk', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
};
