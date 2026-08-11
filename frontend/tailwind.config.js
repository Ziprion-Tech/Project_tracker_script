/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6ff',
          100: '#d9ebff',
          200: '#bcdcff',
          300: '#8ec6ff',
          400: '#59a6ff',
          500: '#3385ff',
          600: '#1b62f5',
          700: '#144de1',
          800: '#1740b6',
          900: '#193a8f',
        },
        ink: {
          900: '#0b1526',
          800: '#101e36',
          700: '#17294a',
          600: '#22365c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,30,54,0.06), 0 4px 16px rgba(16,30,54,0.06)',
        pop: '0 8px 30px rgba(16,30,54,0.16)',
      },
    },
  },
  plugins: [],
};
