/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'SF Pro Display',
          'SF Pro Text',
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'system-ui',
          'sans-serif',
        ],
        mono: ['SF Mono', 'JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        apple: {
          canvas: 'rgb(245, 245, 247)',
          ink: '#1d1d1f',
          muted: '#0000008f',
          darkCanvas: '#000000',
          darkSurface: '#1d1d1f',
          darkElevated: '#2c2c2e',
          blue: '#0071e3',
          blueHover: '#0077ed',
          blueDark: '#2997ff',
        },
      },
      boxShadow: {
        card: '0 2px 12px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.03)',
        apple: '0 8px 30px rgba(0, 0, 0, 0.06)',
      },
    },
  },
  plugins: [],
};
