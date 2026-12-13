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
    colors: { background: '#0b111b', surface: '#131b29', text: '#e6e9ef', textSecondary: '#9aa3b2', accent: '#4f8cff', link: '#79a8ff' },
  },
  {
    id: 'black',
    labelKey: 'themePresetBlack',
    colors: { background: '#000000', surface: '#121212', text: '#f1f1f1', textSecondary: '#a0a0a0', accent: '#ff0033', link: '#3ea6ff' },
  },
  {
    id: 'forest',
    labelKey: 'themePresetForest',
    colors: { background: '#0b1510', surface: '#122319', text: '#e3ede6', textSecondary: '#9db3a5', accent: '#02ab65', link: '#6fd3a0' },
  },
  {
    id: 'plum',
    labelKey: 'themePresetPlum',
    colors: { background: '#170e1d', surface: '#22172c', text: '#ede6f3', textSecondary: '#ab9fb8', accent: '#ac4ce2', link: '#c49cf0' },
  },
  {
    id: 'paper',
    labelKey: 'themePresetPaper',
    colors: { background: '#faf2e2', surface: '#f4e5cc', text: '#2b2118', textSecondary: '#6b5a48', accent: '#c43f02', link: '#9a3412' },
  },
  {
    id: 'unicorn',
    labelKey: 'themePresetUnicorn',
    colors: { background: '#fc00ff', surface: '#dc8add', text: '#613583', textSecondary: '#9141ac', accent: '#57e389', link: '#79a8ff' },
  },
];
