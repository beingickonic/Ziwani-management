import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: 'var(--color-paper)',
        surface: 'var(--color-surface)',
        ink: 'var(--color-ink)',
        muted: 'var(--color-muted)',
        rule: 'var(--color-rule)',
        pine: {
          DEFAULT: 'var(--color-pine)',
          foreground: 'var(--color-pine-foreground)',
        },
        critical: 'var(--color-critical)',
        'dark-critical': '#F0857D',
        warning: 'var(--color-warning)',
        yolk: 'var(--color-warning)',
      },
      fontFamily: {
        sans: ['"Public Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      fontSize: {
        'page-title': ['1.5rem', { lineHeight: '1.25', fontWeight: '600' }],
        'section-title': ['1rem', { lineHeight: '1.375', fontWeight: '600' }],
        body: ['0.875rem', { lineHeight: '1.5', fontWeight: '400' }],
        label: ['0.75rem', { lineHeight: '1.333', fontWeight: '500' }],
      },
      borderRadius: {
        none: '0px',
        control: '6px',
        dialog: '10px',
      },
    },
  },
  plugins: [],
};

export default config;
