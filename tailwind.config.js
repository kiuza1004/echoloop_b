/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: '#070b0f',
          900: '#0c1117',
          850: '#111821',
          800: '#16202b',
          700: '#213040',
        },
      },
      boxShadow: {
        emeraldGlow: '0 0 28px -4px rgba(16, 185, 129, 0.45)',
        roseGlow: '0 0 28px -4px rgba(244, 63, 94, 0.5)',
      },
    },
  },
  plugins: [],
};
