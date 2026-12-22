/**
 * Declarative OAKS settings schema and typed settings parsing for Life Line Chart.
 */

import type { SettingsSchema, SettingsValues } from '@oaksjs/plugin';
import { mergeSettings } from '@oaksjs/plugin/helpers';
import { getMessages } from './i18n.js';

export type ChartType = 'ancestor' | 'descendant';
export type ColorScheme = 'unique' | 'surname' | 'generation' | 'family' | 'sex';
export type ChartOrientation = 'vertical' | 'horizontal';

export interface PluginSettings {
  chartType: ChartType;
  generations: number;
  colorScheme: ColorScheme;
  orientation: ChartOrientation;
  flipAxis: boolean;
  compactLayout: boolean;
  showDates: boolean;
  showMarriageDates: boolean;
  estimateMissingDates: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  chartType: 'ancestor',
  generations: 5,
  colorScheme: 'unique',
  orientation: 'horizontal',
  flipAxis: false,
  compactLayout: true,
  showDates: true,
  showMarriageDates: true,
  estimateMissingDates: true,
};

const VALID_CHART_TYPES = new Set<ChartType>(['ancestor', 'descendant']);
const VALID_COLOR_SCHEMES = new Set<ColorScheme>([
  'unique',
  'surname',
  'generation',
  'family',
  'sex',
]);
const VALID_ORIENTATIONS = new Set<ChartOrientation>(['vertical', 'horizontal']);

function clampGenerations(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SETTINGS.generations;
  return Math.max(1, Math.min(10, Math.round(num)));
}

/** Merges raw OAKS settings with defaults and validates enum/numeric bounds. */
export function parseSettings(raw?: SettingsValues): PluginSettings {
  const merged = mergeSettings(DEFAULT_SETTINGS as unknown as SettingsValues, raw) as Record<
    string,
    unknown
  >;

  const chartType = VALID_CHART_TYPES.has(merged.chartType as ChartType)
    ? (merged.chartType as ChartType)
    : DEFAULT_SETTINGS.chartType;

  const colorScheme = VALID_COLOR_SCHEMES.has(merged.colorScheme as ColorScheme)
    ? (merged.colorScheme as ColorScheme)
    : DEFAULT_SETTINGS.colorScheme;

  const orientation = VALID_ORIENTATIONS.has(merged.orientation as ChartOrientation)
    ? (merged.orientation as ChartOrientation)
    : DEFAULT_SETTINGS.orientation;

  return {
    chartType,
    generations: clampGenerations(merged.generations),
    colorScheme,
    orientation,
    flipAxis: Boolean(merged.flipAxis),
    compactLayout: Boolean(merged.compactLayout),
    showDates: Boolean(merged.showDates),
    showMarriageDates: Boolean(merged.showMarriageDates),
    estimateMissingDates: Boolean(merged.estimateMissingDates),
  };
}

/** Builds the localized OAKS v1 `SettingsSchema`. The first 4 fields are promoted to QuickSettingsBar. */
export function buildSettingsSchema(locale?: string): SettingsSchema {
  const m = getMessages(locale);
  return {
    sections: [
      {
        id: 'chart',
        title: m.sectionChart,
        fields: [
          {
            key: 'chartType',
            type: 'select',
            label: m.chartType,
            default: DEFAULT_SETTINGS.chartType,
            options: [
              { value: 'ancestor', label: m.chartTypeAncestor },
              { value: 'descendant', label: m.chartTypeDescendant },
            ],
          },
          {
            key: 'generations',
            type: 'number',
            label: m.generations,
            min: 1,
            max: 10,
            step: 1,
            default: DEFAULT_SETTINGS.generations,
          },
          {
            key: 'colorScheme',
            type: 'select',
            label: m.colorScheme,
            default: DEFAULT_SETTINGS.colorScheme,
            options: [
              { value: 'unique', label: m.colorUnique },
              { value: 'surname', label: m.colorSurname },
              { value: 'generation', label: m.colorGeneration },
              { value: 'family', label: m.colorFamily },
              { value: 'sex', label: m.colorSex },
            ],
          },
          {
            key: 'orientation',
            type: 'select',
            label: m.orientation,
            default: DEFAULT_SETTINGS.orientation,
            options: [
              { value: 'horizontal', label: m.orientationHorizontal },
              { value: 'vertical', label: m.orientationVertical },
            ],
          },
        ],
      },
      {
        id: 'display',
        title: m.sectionDisplay,
        fields: [
          {
            key: 'flipAxis',
            type: 'boolean',
            label: m.flipAxis,
            default: DEFAULT_SETTINGS.flipAxis,
          },
          {
            key: 'compactLayout',
            type: 'boolean',
            label: m.compactLayout,
            default: DEFAULT_SETTINGS.compactLayout,
          },
          {
            key: 'showDates',
            type: 'boolean',
            label: m.showDates,
            default: DEFAULT_SETTINGS.showDates,
          },
          {
            key: 'showMarriageDates',
            type: 'boolean',
            label: m.showMarriageDates,
            default: DEFAULT_SETTINGS.showMarriageDates,
          },
          {
            key: 'estimateMissingDates',
            type: 'boolean',
            label: m.estimateMissingDates,
            description: m.estimateHelp,
            default: DEFAULT_SETTINGS.estimateMissingDates,
          },
        ],
      },
    ],
  };
}
