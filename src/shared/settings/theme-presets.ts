import type { ThemeColors } from './schema';

export interface ThemePreset {
  id: string;
  labelKey: string;
  colors: ThemeColors;
}

/** Built-in themes. They can't be changed; "+" makes an editable copy. */
export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'midnight',
    labelKey: 'themePresetMidnight',
    colors: { background: '#0d1117', surface: '#161b24', text: '#e6e9ef', textSecondary: '#9aa3b2', accent: '#4f8cff', link: '#79a8ff' },
  },
  {
    id: 'black',
    labelKey: 'themePresetBlack',
    colors: { background: '#000000', surface: '#121212', text: '#f1f1f1', textSecondary: '#a0a0a0', accent: '#ff0033', link: '#3ea6ff' },
  },
  {
    id: 'forest',
    labelKey: 'themePresetForest',
    colors: { background: '#0e1411', surface: '#17211b', text: '#e3ede6', textSecondary: '#9db3a5', accent: '#2fa86a', link: '#6fd3a0' },
  },
  {
    id: 'plum',
    labelKey: 'themePresetPlum',
    colors: { background: '#151019', surface: '#201926', text: '#ede6f3', textSecondary: '#ab9fb8', accent: '#a855d8', link: '#c49cf0' },
  },
  {
    id: 'paper',
    labelKey: 'themePresetPaper',
    colors: { background: '#f7f2e8', surface: '#efe6d6', text: '#2b2118', textSecondary: '#6b5a48', accent: '#c2410c', link: '#9a3412' },
  },
  {
    id: 'unicorn',
    labelKey: 'themePresetUnicorn',
    colors: { background: '#fc00ff', surface: '#dc8add', text: '#613583', textSecondary: '#9141ac', accent: '#57e389', link: '#79a8ff' },
  },
];
