import type { Config } from 'tailwindcss';

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '"Noto Sans Kannada"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Noto Sans Kannada"', 'monospace'],
      },
      colors: {
        base: 'var(--bg-base)',
        panel: 'var(--bg-panel)',
        elevated: 'var(--bg-elevated)',
        line: 'var(--border-default)',
        pri: 'var(--text-primary)',
        sec: 'var(--text-secondary)',
        mut: 'var(--text-muted)',
      },
    },
  },
  plugins: [],
} satisfies Config;
