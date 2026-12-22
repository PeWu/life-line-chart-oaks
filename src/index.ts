/*!
 * Life Line Chart — OAKS v1 Visualization Plugin
 * Inspired by Gramps LifeLineChartView and CWSchulze/life_line_chart
 * Copyright (c) 2026 Przemek Wiech
 * Licensed under the MIT License.
 */
/// <reference types="@oaksjs/plugin/assets" />

import {
  type ExportFormat,
  type ExportOptions,
  type ExportResult,
  type InitPayload,
  type OaksPluginCallbacks,
  type OaksPluginContext,
  type SettingsValues,
  type SimpleData,
  type ThemeMode,
} from '@oaksjs/plugin';
import {
  applyOaksTheme,
  autoMountPlugin,
  createRenderController,
  injectStyle,
  isPartialSubgraph,
} from '@oaksjs/plugin/helpers';
import { exportLifeLineChart } from './export.js';
import { getMessages, type LifeLineMessages } from './i18n.js';
import { buildLifeLineLayout, type LifeLineLayout } from './layout.js';
import { renderLifeLineChart, updateChartSelection } from './renderer.js';
import { buildSettingsSchema, parseSettings, type PluginSettings } from './settings.js';
import stylesCss from './styles.css';
import { LifeLineViewport } from './viewport.js';

type ViewState = 'idle' | 'loading' | 'ready' | 'no-root' | 'not-found' | 'error';

/** Coordinates OAKS lifecycle events, ancestor/descendant queries, layout, rendering, and exports. */
export class LifeLineChartController {
  private readonly ctx: OaksPluginContext<'simple'>;
  private readonly renderCtrl = createRenderController();

  private viewport!: LifeLineViewport;
  private styleEl: HTMLStyleElement | null = null;
  private settings: PluginSettings;
  private theme: ThemeMode;
  private locale: string;
  private messages: LifeLineMessages;
  private currentRootId: string | null;
  private selectedPersonId: string | null;
  private lastData: SimpleData | null = null;
  private lastLayout: LifeLineLayout | null = null;
  private viewState: ViewState = 'idle';
  private isPartialDataset = false;
  private destroyed = false;

  constructor(init: InitPayload, ctx: OaksPluginContext<'simple'>) {
    this.ctx = ctx;
    this.settings = parseSettings(init.settings);
    this.theme = init.theme === 'dark' ? 'dark' : 'light';
    this.locale = init.locale ?? 'en';
    this.messages = getMessages(this.locale);
    this.currentRootId = init.rootPersonId ?? null;
    this.selectedPersonId = init.selectedPersonId ?? null;
  }

  /** Injects styles, builds the viewport shell, and loads the initial chart. */
  mount(): void {
    applyOaksTheme(this.theme);
    this.styleEl = injectStyle(stylesCss, 'life-line-chart-styles');
    this.viewport = new LifeLineViewport(this.messages, this.theme);
    void this.loadData();
  }

  /** Changes the root person and reloads data (skipping duplicate fetches). */
  async setRoot(personId: string | null): Promise<void> {
    if (personId === this.currentRootId && (this.lastLayout || this.viewState === 'loading')) {
      return;
    }
    this.currentRootId = personId;
    this.viewport.resetZoomFlag();
    await this.loadData();
  }

  /** Updates the highlighted selection and selection pill in place without rebuilding the SVG. */
  setSelected(personId: string | null): void {
    this.selectedPersonId = personId;
    if (this.lastLayout) {
      updateChartSelection(this.viewport.svgEl, this.selectedPersonId);
      this.refreshSelectionPill();
    }
  }

  /** Applies updated plugin settings, re-fetching only when chart mode or generation depth changes. */
  async updateSettings(raw: SettingsValues): Promise<void> {
    const prev = this.settings;
    this.settings = parseSettings(raw);

    const needsFetch =
      this.settings.chartType !== prev.chartType || this.settings.generations !== prev.generations;

    const geometryChanged =
      needsFetch ||
      this.settings.orientation !== prev.orientation ||
      this.settings.flipAxis !== prev.flipAxis ||
      this.settings.compactLayout !== prev.compactLayout ||
      this.settings.estimateMissingDates !== prev.estimateMissingDates;

    if (geometryChanged) {
      this.viewport.resetZoomFlag();
    }

    if (needsFetch) {
      await this.loadData();
    } else if (this.lastData && this.currentRootId) {
      this.rebuildFromData(geometryChanged);
    }
  }

  /** Switches light/dark theme styling and redraws the current chart. */
  setTheme(theme: ThemeMode): void {
    this.theme = theme === 'dark' ? 'dark' : 'light';
    this.viewport.setTheme(this.theme);
    if (this.lastData && this.currentRootId) {
      this.rebuildFromData(false);
    }
  }

  /** Updates UI strings, active empty/error/notice states, and re-emits the localized settings schema. */
  setLocale(locale: string): void {
    this.locale = locale;
    this.messages = getMessages(locale);
    this.viewport.setMessages(this.messages);
    this.ctx.setSettingsSchema(buildSettingsSchema(locale));

    if (this.viewState === 'no-root') {
      this.viewport.showEmpty(this.messages.emptyNoRoot);
    } else if (this.viewState === 'loading') {
      this.viewport.showEmpty(this.messages.loading);
    } else if (this.viewState === 'not-found') {
      this.viewport.showEmpty(this.messages.emptyNotFound);
    } else if (this.viewState === 'error') {
      this.viewport.showEmpty(this.messages.loadError, () => void this.loadData());
    } else if (this.lastLayout) {
      this.redrawSvg(false);
    }

    if (this.isPartialDataset) {
      this.viewport.showNotice(this.messages.partialNotice);
    }
  }

  /** Exports the active chart in SVG, PNG, PDF, or printable HTML format. */
  async handleExport(format: ExportFormat, options?: ExportOptions): Promise<ExportResult> {
    if (!this.lastData || !this.currentRootId || !this.lastLayout) {
      throw new Error('No life line chart available to export.');
    }
    return exportLifeLineChart({
      data: this.lastData,
      rootPersonId: this.currentRootId,
      settings: this.settings,
      locale: this.locale,
      messages: this.messages,
      format,
      options,
    });
  }

  /** Cancels in-flight queries, releases DOM observers/listeners, and removes injected styles. */
  destroy(): void {
    this.destroyed = true;
    this.renderCtrl.cancel();
    this.viewport?.destroy();
    this.styleEl?.remove();
    this.styleEl = null;
  }

  /** Queries ancestor or descendant data for `currentRootId` with stale-render cancellation. */
  private async loadData(): Promise<void> {
    const { isCurrent, signal } = this.renderCtrl.begin();
    if (!this.currentRootId) {
      this.lastData = null;
      this.lastLayout = null;
      this.isPartialDataset = false;
      this.viewState = 'no-root';
      this.viewport.hideNotice();
      this.viewport.showEmpty(this.messages.emptyNoRoot);
      return;
    }

    // Invalidate the snapshot before any export or cosmetic redraw can see the new root.
    this.lastData = null;
    this.lastLayout = null;
    this.isPartialDataset = false;
    this.viewport.hideNotice();
    this.viewState = 'loading';
    this.viewport.showEmpty(this.messages.loading);

    try {
      const genParam = Math.max(1, this.settings.generations - 1);
      const res =
        this.settings.chartType === 'ancestor'
          ? await this.ctx.getAncestors(
              { personId: this.currentRootId, generations: genParam },
              { signal },
            )
          : await this.ctx.getDescendants(
              { personId: this.currentRootId, generations: genParam },
              { signal },
            );

      if (!isCurrent() || this.destroyed) return;

      this.lastData = res.data;
      this.isPartialDataset = isPartialSubgraph(res, this.ctx.init.sourceInfo);
      if (this.isPartialDataset) {
        this.viewport.showNotice(this.messages.partialNotice);
      } else {
        this.viewport.hideNotice();
      }
      this.rebuildFromData(true);
    } catch {
      if (!isCurrent() || this.destroyed) return;
      this.lastData = null;
      this.lastLayout = null;
      this.isPartialDataset = false;
      this.viewState = 'error';
      this.viewport.hideNotice();
      this.viewport.showEmpty(this.messages.loadError, () => void this.loadData());
    }
  }

  /** Rebuilds the chronological layout from cached `SimpleData` and redraws the SVG. */
  private rebuildFromData(shouldFit: boolean): void {
    if (!this.lastData || !this.currentRootId) return;
    const layout = buildLifeLineLayout(this.lastData, this.currentRootId, {
      chartType: this.settings.chartType,
      generations: this.settings.generations,
      colorScheme: this.settings.colorScheme,
      orientation: this.settings.orientation,
      flipAxis: this.settings.flipAxis,
      compactLayout: this.settings.compactLayout,
      estimateMissingDates: this.settings.estimateMissingDates,
      theme: this.theme,
    });

    if (!layout) {
      this.lastData = null;
      this.lastLayout = null;
      this.isPartialDataset = false;
      this.viewState = 'not-found';
      this.viewport.hideNotice();
      this.viewport.showEmpty(this.messages.emptyNotFound);
      return;
    }

    this.lastLayout = layout;
    this.viewState = 'ready';
    this.redrawSvg(shouldFit);
  }

  /** Renders the active layout into the viewport SVG and refreshes UI overlays. */
  private redrawSvg(shouldFit: boolean): void {
    if (!this.lastLayout) return;
    const size = renderLifeLineChart(
      this.viewport.svgEl,
      this.lastLayout,
      {
        theme: this.theme,
        selectedPersonId: this.selectedPersonId,
        showDates: this.settings.showDates,
        showMarriageDates: this.settings.showMarriageDates,
        messages: this.messages,
      },
      {
        onSelectPerson: (personId) => {
          this.selectedPersonId = personId;
          this.ctx.selectPerson(personId);
          updateChartSelection(this.viewport.svgEl, this.selectedPersonId);
          this.refreshSelectionPill();
        },
        onFocusPerson: (personId) => {
          if (personId === this.currentRootId) return;
          this.focusPersonAsRoot(personId);
        },
      },
    );
    this.viewport.setChartSize(size, shouldFit);
    this.refreshSelectionPill();
  }

  /** Resolves a display name for an out-of-tree selection if present in `lastData`. */
  private resolveOutOfTreeLabel(personId: string | null): string | undefined {
    if (!personId || !this.lastData) return undefined;
    const ind = this.lastData.individuals.find((p) => p.id === personId);
    if (!ind) return undefined;
    const full =
      (ind.name.full ?? '').trim() || `${ind.name.given ?? ''} ${ind.name.surname ?? ''}`.trim();
    return full || this.messages.unnamed;
  }

  /** Syncs the selection pill with the current layout and selection state. */
  private refreshSelectionPill(): void {
    this.viewport.updateSelectionPill(
      this.lastLayout,
      this.selectedPersonId,
      this.currentRootId,
      (personId) => this.focusPersonAsRoot(personId),
      this.resolveOutOfTreeLabel(this.selectedPersonId),
    );
  }

  /** Promotes `personId` to the active root person and notifies the host shell. */
  private focusPersonAsRoot(personId: string): void {
    this.currentRootId = personId;
    this.viewport.resetZoomFlag();
    this.ctx.setRootPerson(personId);
    void this.loadData();
  }
}

/** Creates an isolated OAKS plugin callback set backed by a `LifeLineChartController`. */
export function createLifeLineChartPluginCallbacks(): OaksPluginCallbacks<'simple'> {
  let controller: LifeLineChartController | null = null;

  return {
    async onInit(init, ctx) {
      controller = new LifeLineChartController(init, ctx);
      controller.mount();
      return {
        settingsSchema: buildSettingsSchema(init.locale),
        supportedExports: ['svg', 'png', 'pdf', 'print-html'],
      };
    },
    async onRootPersonChange(personId) {
      void controller?.setRoot(personId);
    },
    onSelectedPersonChange(personId) {
      controller?.setSelected(personId);
    },
    async onSettingsChange(settings) {
      void controller?.updateSettings(settings);
    },
    onThemeChange(theme) {
      controller?.setTheme(theme);
    },
    onLocaleChange(locale) {
      controller?.setLocale(locale);
    },
    async onExport(format, options) {
      if (!controller) throw new Error('Plugin not initialized');
      return controller.handleExport(format, options);
    },
    onDestroy() {
      controller?.destroy();
      controller = null;
    },
  };
}

autoMountPlugin<'simple'>(createLifeLineChartPluginCallbacks);
