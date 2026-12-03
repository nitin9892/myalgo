/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        slate: {
          850: '#0d121d',
        },
        terminal: {
          void: '#020305',
          panel: '#07090f',
          surface: '#0c1018',
          elevated: '#111723',
          line: '#1b2232',
          blue: '#2962ff',
          bull: '#00e676',
          bear: '#ff3b5c',
          gold: '#ffb020',
        },
        brand: {
          50: '#eff6ff',
          100: '#dbeafe',
          500: '#2962ff',
          600: '#1e4fd8',
          700: '#1d4ed8',
        },
      },
    },
  },
  plugins: [],
};
