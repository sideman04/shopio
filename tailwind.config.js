/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
      colors: {
        // Core neutrals resolve through the global theme tokens.
        ink: {
          DEFAULT: 'var(--foreground)',
          900: 'var(--foreground)',
          800: 'var(--foreground-secondary)',
          700: 'var(--foreground-secondary)',
          600: 'var(--muted-foreground)',
          500: 'var(--muted-foreground)',
          400: 'var(--muted-foreground)',
          300: 'var(--border-strong)',
          200: 'var(--border)',
          100: 'var(--surface-muted)',
          50: 'var(--surface-subtle)',
        },
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: {
          DEFAULT: 'var(--card)',
          foreground: 'var(--card-foreground)',
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)',
        },
        border: 'var(--border)',
        input: 'var(--input)',
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)',
        },
        secondary: {
          DEFAULT: 'var(--secondary)',
          foreground: 'var(--secondary-foreground)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          foreground: 'var(--accent-foreground)',
        },
        destructive: {
          DEFAULT: 'var(--destructive)',
          foreground: 'var(--destructive-foreground)',
        },
        success: {
          50: 'var(--success-subtle)',
          100: 'var(--success-border)',
          600: 'var(--success)',
          700: 'var(--success-strong)',
        },
        gray: {
          50: 'var(--surface-subtle)',
          100: 'var(--surface-muted)',
          200: 'var(--border)',
          300: 'var(--border-strong)',
          400: 'var(--muted-foreground)',
          500: 'var(--muted-foreground)',
          600: 'var(--foreground-secondary)',
          700: 'var(--foreground-secondary)',
          800: 'var(--foreground)',
          900: 'var(--foreground)',
        },
        slate: {
          50: 'var(--surface-subtle)',
          100: 'var(--surface-muted)',
          200: 'var(--border)',
          300: 'var(--border-strong)',
          400: 'var(--muted-foreground)',
          500: 'var(--muted-foreground)',
          600: 'var(--foreground-secondary)',
          700: 'var(--foreground-secondary)',
          800: 'var(--foreground)',
          900: 'var(--foreground)',
        },
        // Warm beige / sand — promotional sections.
        sand: {
          50: 'var(--sand-50)',
          100: 'var(--sand-100)',
          200: 'var(--sand-200)',
          300: 'var(--sand-300)',
          400: 'var(--sand-400)',
          500: 'var(--sand-500)',
        },
        // Ragize brand gold — sampled from the official logo. Used sparingly:
        // active navigation, badges, ratings, primary accents and rewards.
        gold: {
          50: 'var(--gold-50)',
          100: 'var(--gold-100)',
          200: 'var(--gold-200)',
          300: 'var(--gold-300)',
          400: '#F2B83B',
          500: '#E8A317',
          600: 'var(--gold-600)',
          700: 'var(--gold-700)',
          DEFAULT: '#E8A317',
        },
        // Deep navy from the official logo wordmark. Chart series + brand-dark surfaces.
        navy: {
          DEFAULT: '#0B2C4C',
          600: '#14406B',
          700: '#0E355A',
          800: '#0B2C4C',
          900: '#071E36',
        },
        danger: {
          50: 'var(--danger-subtle)',
          100: 'var(--danger-border)',
          600: 'var(--destructive)',
          700: 'var(--danger-strong)',
        },
        info: {
          50: 'var(--info-subtle)',
          100: 'var(--info-border)',
          600: 'var(--info)',
          700: 'var(--info-strong)',
        },
      },
      borderRadius: {
        card: '0.75rem',
        panel: '1rem',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(17, 17, 17, 0.04), 0 1px 3px 0 rgba(17, 17, 17, 0.06)',
        lift: '0 12px 32px -12px rgba(17, 17, 17, 0.18)',
        header: '0 1px 0 0 rgba(17, 17, 17, 0.06)',
        dropdown: '0 16px 40px -12px rgba(17, 17, 17, 0.22), 0 2px 8px -2px rgba(17, 17, 17, 0.08)',
        drawer: '-12px 0 40px -12px rgba(17, 17, 17, 0.25)',
      },
      transitionTimingFunction: {
        brand: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      transitionDuration: {
        brand: '200ms',
      },
      maxWidth: {
        container: '80rem',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
        'slide-in-left': {
          from: { transform: 'translateX(-100%)' },
          to: { transform: 'translateX(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        pop: {
          '0%': { opacity: '0', transform: 'scale(0.92)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 150ms ease-out',
        'slide-up': 'slide-up 180ms ease-out',
        'slide-in-right': 'slide-in-right 200ms ease-out',
        'slide-in-left': 'slide-in-left 200ms ease-out',
        pop: 'pop 180ms cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
}
