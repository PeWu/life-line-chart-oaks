/**
 * Color palettes for Life Line Chart (unique, surname, generation, family branch, sex)
 * tuned for accessible contrast in both light and dark themes.
 */

import type { SimpleIndividual, ThemeMode } from '@oaksjs/plugin';
import type { ColorScheme } from './settings.js';

export interface ThemePalette {
  background: string;
  gridLine: string;
  gridLineMajor: string;
  axisText: string;
  labelText: string;
  labelSubtext: string;
  labelHalo: string;
  connectorStroke: string;
  marriageStroke: string;
  marriageFill: string;
  rootRing: string;
  selectionStroke: string;
}

const LIGHT_PALETTE: ThemePalette = {
  background: '#f8fafc',
  gridLine: '#e2e8f0',
  gridLineMajor: '#cbd5e1',
  axisText: '#64748b',
  labelText: '#0f172a',
  labelSubtext: '#475569',
  labelHalo: 'rgba(248, 250, 252, 0.88)',
  connectorStroke: '#94a3b8',
  marriageStroke: '#475569',
  marriageFill: '#ffffff',
  rootRing: '#0f172a',
  selectionStroke: '#0f172a',
};

const DARK_PALETTE: ThemePalette = {
  background: '#0f172a',
  gridLine: '#1e293b',
  gridLineMajor: '#334155',
  axisText: '#94a3b8',
  labelText: '#f1f5f9',
  labelSubtext: '#cbd5e1',
  labelHalo: 'rgba(15, 23, 42, 0.88)',
  connectorStroke: '#64748b',
  marriageStroke: '#cbd5e1',
  marriageFill: '#0f172a',
  rootRing: '#f8fafc',
  selectionStroke: '#f8fafc',
};

export function getThemePalette(theme: ThemeMode): ThemePalette {
  return theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}

/** Deterministic FNV-1a 32-bit hash for reproducible color assignment. */
function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Converts HSL (h in 0..360, s/l in 0..100) to hex `#rrggbb`. */
function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const GENERATION_COLORS_LIGHT = [
  '#2563eb',
  '#0d9488',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#059669',
  '#db2777',
  '#4f46e5',
  '#ea580c',
  '#0284c7',
];

const GENERATION_COLORS_DARK = [
  '#60a5fa',
  '#2dd4bf',
  '#fbbf24',
  '#f87171',
  '#a78bfa',
  '#34d399',
  '#f472b6',
  '#818cf8',
  '#fb923c',
  '#38bdf8',
];

/** Computes the lifeline color for an individual under the active `ColorScheme` and `ThemeMode`. */
export function resolveLifelineColor(params: {
  person: SimpleIndividual;
  generation: number;
  branchKey: string;
  colorScheme: ColorScheme;
  theme: ThemeMode;
}): string {
  const { person, generation, branchKey, colorScheme, theme } = params;
  const isDark = theme === 'dark';

  if (colorScheme === 'generation') {
    const palette = isDark ? GENERATION_COLORS_DARK : GENERATION_COLORS_LIGHT;
    return palette[Math.abs(generation) % palette.length]!;
  }

  if (colorScheme === 'sex') {
    if (person.sex === 'M') return isDark ? '#60a5fa' : '#2563eb';
    if (person.sex === 'F') return isDark ? '#f472b6' : '#db2777';
    return isDark ? '#94a3b8' : '#64748b';
  }

  let seed: string;
  if (colorScheme === 'surname') {
    const surname = (person.name.surname ?? '').trim().toLowerCase();
    seed = surname || person.id;
  } else if (colorScheme === 'family') {
    seed = branchKey || person.id;
  } else {
    // 'unique' — matches life_line_chart's default per-individual deterministic color
    seed = `${person.name.full ?? ''}#${person.id}`;
  }

  const hash = hashString(seed);
  // Golden-angle-like spread across 360 degrees for distinct hues
  const hue = (hash * 137.508) % 360;
  const sat = isDark ? 68 + (hash % 14) : 60 + (hash % 16);
  const light = isDark ? 56 + ((hash >> 4) % 12) : 42 + ((hash >> 4) % 10);
  return hslToHex(hue, sat, light);
}
