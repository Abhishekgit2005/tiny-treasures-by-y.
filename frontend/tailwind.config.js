/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Sticker theme. Older token names are kept so every screen picks the new look up:
      // ivory = paper, cocoa = ink, gold = sunshine yellow, blush = pink, sage = leaf green.
      colors: {
        ivory: { DEFAULT: '#F7EBD8', 50: '#FFF9EE', 100: '#F7EBD8', 200: '#F0DFC4', 300: '#E3CFAE' },
        blush: { DEFAULT: '#F5B3CB', 50: '#FDEAF1', 100: '#FAD3E1', 200: '#F5B3CB', 400: '#EE8FB0', 600: '#C23B6B' },
        sage: { DEFAULT: '#9DD08E', 50: '#E9F5E4', 100: '#CFE9C6', 200: '#B4DCA8', 400: '#9DD08E', 600: '#2F7D32', 800: '#1F5A25' },
        gold: { DEFAULT: '#F5C93C', 200: '#FBE8A6', 400: '#F8D866', 600: '#F5C93C', 800: '#8A5A00' },
        cocoa: { DEFAULT: '#2B1C16', 300: '#7D6B60', 500: '#53423A', 700: '#2B1C16', 900: '#2B1C16' },
        ink: '#2B1C16',
        tomato: { DEFAULT: '#D12A3C', 600: '#B01F30' },
        sky: { DEFAULT: '#5AA9E6', 100: '#CFE5F7' },
        peach: { DEFAULT: '#F7BC9F' },
      },
      fontFamily: {
        display: ['"Bagel Fat One"', '"Nunito"', 'system-ui', 'sans-serif'],
        sans: ['Nunito', 'system-ui', 'sans-serif'],
        hand: ['Gaegu', '"Nunito"', 'cursive'],
      },
      boxShadow: {
        lift: '5px 5px 0 0 #2B1C16',
        pop: '4px 4px 0 0 #2B1C16',
        'pop-sm': '3px 3px 0 0 #2B1C16',
      },
    },
  },
  plugins: [],
}
