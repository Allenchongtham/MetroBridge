import { useEffect } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { Theme } from '@/store/storeTypes';

const STORAGE_KEY = 'metrobridge.theme';

export function readSavedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

/** Keep the <html> class in sync with the theme and remember the choice. */
export function useThemeClass(): void {
  const theme = useControlRoomStore((s) => s.ui.theme);

  useEffect(() => {
    const saved = readSavedTheme();
    if (saved) useControlRoomStore.getState().setTheme(saved);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Storage unavailable (private mode); the theme still applies for this session.
    }
  }, [theme]);
}
