import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  THEMES,
  THEME_LIST,
  type ThemeId,
  type ThemePalette,
} from './palette.ts';

const THEME_STORE_KEY = 'campus_ui_theme_v1';
const TAP_EFFECT_STORE_KEY = 'campus_tap_effect_v1';
const CUSTOM_HERO_URI_STORE_KEY = 'campus_custom_hero_uri_v1';

interface ThemeContextValue {
  themeId: ThemeId;
  theme: ThemePalette;
  themes: ThemePalette[];
  setThemeId: (id: ThemeId) => void;
  cycleTheme: () => ThemePalette;
  tapEffectEnabled: boolean;
  setTapEffectEnabled: (enabled: boolean) => void;
  customHeroUri: string | null;
  setCustomHeroUri: (uri: string | null) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeId: 'aurora',
  theme: THEMES.aurora,
  themes: THEME_LIST,
  setThemeId: () => {},
  cycleTheme: () => THEMES.aurora,
  tapEffectEnabled: true,
  setTapEffectEnabled: () => {},
  customHeroUri: null,
  setCustomHeroUri: () => {},
});

function isValidThemeId(val: string | null): val is ThemeId {
  return (
    val === 'aurora' ||
    val === 'sakura' ||
    val === 'matcha' ||
    val === 'midnight'
  );
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ThemeId>('aurora');
  const [tapEffectEnabled, setTapEffectEnabledState] = useState(true);
  const [customHeroUri, setCustomHeroUriState] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [saved, savedTap, savedHero] = await Promise.all([
          SecureStore.getItemAsync(THEME_STORE_KEY),
          SecureStore.getItemAsync(TAP_EFFECT_STORE_KEY),
          SecureStore.getItemAsync(CUSTOM_HERO_URI_STORE_KEY),
        ]);
        if (isValidThemeId(saved)) {
          setThemeIdState(saved);
        }
        if (savedTap === '0' || savedTap === 'false') {
          setTapEffectEnabledState(false);
        }
        if (savedHero && savedHero.trim()) {
          setCustomHeroUriState(savedHero.trim());
        }
      } catch {
        // Use default theme
      }
    })();
  }, []);

  const setThemeId = useCallback((id: ThemeId) => {
    setThemeIdState(id);
    SecureStore.setItemAsync(THEME_STORE_KEY, id).catch(() => {});
  }, []);

  const setTapEffectEnabled = useCallback((enabled: boolean) => {
    setTapEffectEnabledState(enabled);
    SecureStore.setItemAsync(TAP_EFFECT_STORE_KEY, enabled ? '1' : '0').catch(
      () => {}
    );
  }, []);

  const setCustomHeroUri = useCallback((uri: string | null) => {
    const cleaned = uri && uri.trim() ? uri.trim() : null;
    setCustomHeroUriState(cleaned);
    if (cleaned) {
      SecureStore.setItemAsync(CUSTOM_HERO_URI_STORE_KEY, cleaned).catch(
        () => {}
      );
    } else {
      SecureStore.deleteItemAsync(CUSTOM_HERO_URI_STORE_KEY).catch(() => {});
    }
  }, []);

  const cycleTheme = useCallback(() => {
    const idx = THEME_LIST.findIndex((t) => t.id === themeId);
    const next = THEME_LIST[(idx + 1) % THEME_LIST.length];
    setThemeId(next.id);
    return next;
  }, [setThemeId, themeId]);

  const resolvedTheme = useMemo<ThemePalette>(() => {
    const base = THEMES[themeId];
    if (!customHeroUri) return base;
    return {
      ...base,
      heroImage: { uri: customHeroUri },
    };
  }, [customHeroUri, themeId]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      theme: resolvedTheme,
      themes: THEME_LIST,
      setThemeId,
      cycleTheme,
      tapEffectEnabled,
      setTapEffectEnabled,
      customHeroUri,
      setCustomHeroUri,
    }),
    [
      customHeroUri,
      cycleTheme,
      resolvedTheme,
      setCustomHeroUri,
      setTapEffectEnabled,
      setThemeId,
      tapEffectEnabled,
      themeId,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
