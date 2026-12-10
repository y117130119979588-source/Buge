import type { ImageSourcePropType } from 'react-native';

export type ThemeId = 'aurora' | 'sakura' | 'matcha' | 'midnight';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  tagline: string;
  isDark: boolean;
  statusBarStyle: 'dark' | 'light';
  heroImage: ImageSourcePropType;
  heroFallbackBg: string;
  heroEyebrowColor: string;
  heroSubColor: string;
  toastBg: string;
  toastText: string;

  bg: string;
  surface: string;
  surfaceSubtle: string;
  surfaceAccent: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySoft: string;
  primaryDark: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  teal: string;
  tealSoft: string;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  aurora: {
    id: 'aurora',
    name: '极光靛蓝',
    tagline: '清爽现代 · 默认校园风',
    isDark: false,
    statusBarStyle: 'dark',
    heroImage: require('../../assets/hero-banner.jpg'),
    heroFallbackBg: '#3730A3',
    heroEyebrowColor: '#A5B4FC',
    heroSubColor: '#E0E7FF',
    toastBg: '#0F172A',
    toastText: '#FFFFFF',

    bg: '#F6F8FB',
    surface: '#FFFFFF',
    surfaceSubtle: '#EEF2F8',
    surfaceAccent: '#EEF2FF',
    border: '#E2E8F0',
    borderStrong: '#CBD5E1',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#94A3B8',
    primary: '#4F46E5',
    primarySoft: '#E0E7FF',
    primaryDark: '#3730A3',
    success: '#059669',
    successSoft: '#D1FAE5',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    teal: '#0D9488',
    tealSoft: '#CCFBF1',
  },
  sakura: {
    id: 'sakura',
    name: '樱花手帐',
    tagline: '暖粉奶油 · 温柔治愈风',
    isDark: false,
    statusBarStyle: 'dark',
    heroImage: require('../../assets/theme-sakura.jpg'),
    heroFallbackBg: '#9D174D',
    heroEyebrowColor: '#FBCFE8',
    heroSubColor: '#FCE7F3',
    toastBg: '#4C0519',
    toastText: '#FFF1F2',

    bg: '#FFF8FA',
    surface: '#FFFFFF',
    surfaceSubtle: '#FDF2F8',
    surfaceAccent: '#FCE7F3',
    border: '#F9D6E5',
    borderStrong: '#F4B4CE',
    textPrimary: '#3B1125',
    textSecondary: '#7A465F',
    textMuted: '#B4839A',
    primary: '#DB2777',
    primarySoft: '#FCE7F3',
    primaryDark: '#9D174D',
    success: '#059669',
    successSoft: '#D1FAE5',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    danger: '#E11D48',
    dangerSoft: '#FFE4E6',
    teal: '#0D9488',
    tealSoft: '#CCFBF1',
  },
  matcha: {
    id: 'matcha',
    name: '森系抹茶',
    tagline: '护眼米绿 · 清新自习风',
    isDark: false,
    statusBarStyle: 'dark',
    heroImage: require('../../assets/theme-matcha.jpg'),
    heroFallbackBg: '#14532D',
    heroEyebrowColor: '#BBF7D0',
    heroSubColor: '#DCFCE7',
    toastBg: '#064E3B',
    toastText: '#ECFDF5',

    bg: '#F4F8F4',
    surface: '#FFFFFF',
    surfaceSubtle: '#EAF2EA',
    surfaceAccent: '#E2F3E7',
    border: '#D5E5D8',
    borderStrong: '#B5D0BA',
    textPrimary: '#132A1B',
    textSecondary: '#3F5F4A',
    textMuted: '#7A9984',
    primary: '#15803D',
    primarySoft: '#DCFCE7',
    primaryDark: '#166534',
    success: '#059669',
    successSoft: '#D1FAE5',
    warning: '#CA8A04',
    warningSoft: '#FEF9C3',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    teal: '#0F766E',
    tealSoft: '#CCFBF1',
  },
  midnight: {
    id: 'midnight',
    name: '深空暗夜',
    tagline: '深夜刷题 · 极客护眼暗黑',
    isDark: true,
    statusBarStyle: 'light',
    heroImage: require('../../assets/theme-midnight.jpg'),
    heroFallbackBg: '#0F172A',
    heroEyebrowColor: '#93C5FD',
    heroSubColor: '#CBD5E1',
    toastBg: '#1E293B',
    toastText: '#F8FAFC',

    bg: '#090E1A',
    surface: '#111827',
    surfaceSubtle: '#1E293B',
    surfaceAccent: '#1E1B4B',
    border: '#1F2937',
    borderStrong: '#334155',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#64748B',
    primary: '#818CF8',
    primarySoft: '#1E1B4B',
    primaryDark: '#6366F1',
    success: '#34D399',
    successSoft: '#064E3B',
    warning: '#FBBF24',
    warningSoft: '#451A03',
    danger: '#F87171',
    dangerSoft: '#450A0A',
    teal: '#2DD4BF',
    tealSoft: '#134E4A',
  },
};

export const THEME_LIST: ThemePalette[] = [
  THEMES.aurora,
  THEMES.sakura,
  THEMES.matcha,
  THEMES.midnight,
];

// Default fallback export for static helpers
export const THEME = THEMES.aurora;
