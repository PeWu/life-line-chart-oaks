/**
 * DOM shell, pan/zoom viewport (`createSvgViewport`), notice banner, and selection pill
 * for the Life Line Chart plugin.
 */

import type { ThemeMode } from '@oaksjs/plugin';
import { createSvgViewport, type SvgViewportHandle } from '@oaksjs/plugin/helpers';
import type { LifeLineMessages } from './i18n.js';
import type { LifeLineLayout } from './layout.js';
import { formatPersonName } from './renderer.js';

/** Manages the chart canvas container, pan/zoom controls, empty state, notice banner, and selection pill. */
export class LifeLineViewport {
  readonly svgEl: SVGSVGElement;

  private readonly vp: SvgViewportHandle;
  private readonly fallbackContainer: HTMLDivElement | null;
  private messages: LifeLineMessages;

  constructor(messages: LifeLineMessages, theme: ThemeMode = 'light') {
    this.messages = messages;

    const mountTarget = document.getElementById('app');
    if (!mountTarget) {
      this.fallbackContainer = document.createElement('div');
      this.fallbackContainer.className = 'llc-root';
      document.body.append(this.fallbackContainer);
    } else {
      this.fallbackContainer = null;
    }

    this.vp = createSvgViewport({
      svgId: 'llc-svg',
      svgRole: 'region',
      ariaLabel: messages.title,
      viewportClass: 'llc-viewport',
      defaultToolbarLabels: {
        zoomOut: messages.zoomOut,
        zoomFit: messages.zoomFit,
        zoomIn: messages.zoomIn,
      },
      withNoticeBanner: true,
      minZoom: 0.05,
      maxZoom: 8,
      padding: 16,
      fitMode: 'contain',
      container: mountTarget ?? this.fallbackContainer,
    });
    this.vp.setTheme(theme);
    this.vp.ensureMounted();

    const svg = this.vp.getSvg();
    if (!svg) {
      throw new Error('Failed to mount Life Line Chart SVG viewport.');
    }
    svg.classList.add('llc-svg');
    this.svgEl = svg;
  }

  /** Applies light/dark theme tokens to the viewport document. */
  setTheme(theme: ThemeMode): void {
    this.vp.setTheme(theme);
  }

  /** Updates localized labels on the SVG landmark and zoom toolbar buttons. */
  setMessages(messages: LifeLineMessages): void {
    this.messages = messages;
    this.vp.setAriaLabel(messages.title);
    this.vp.setToolbarLabels({
      zoomOut: messages.zoomOut,
      zoomFit: messages.zoomFit,
      zoomIn: messages.zoomIn,
    });
  }

  /** Resets the user-zoomed flag so the next chart render or resize auto-fits the viewport. */
  resetZoomFlag(): void {
    this.vp.resetZoomFlag();
  }

  /** Records the rendered SVG dimensions and optionally fits the chart inside the viewport. */
  setChartSize(size: { width: number; height: number }, shouldFit: boolean): void {
    this.vp.setChartSize([size.width, size.height]);
    this.vp.hideEmpty();
    if (shouldFit) {
      this.vp.fitToViewport({ animate: false });
    }
  }

  /** Clears the SVG and displays a centered status/empty message. */
  showEmpty(msg: string, retry?: () => void): void {
    this.vp.setSelectionPill(null);
    this.vp.showEmpty(msg);
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'llc-retry';
      button.textContent = this.messages.retry;
      button.onclick = retry;
      this.svgEl.parentElement?.parentElement?.querySelector('.oaks-empty')?.append(button);
    }
  }

  /** Displays the dismissible top-left partial/lazy dataset notice banner. */
  showNotice(msg: string): void {
    this.vp.setNotice(msg, this.messages.dismissNotice);
  }

  /** Hides the top-left notice banner. */
  hideNotice(): void {
    this.vp.setNotice(null);
  }

  /** Updates the bottom-left selection pill with the selected person's name, generation, and re-root action. */
  updateSelectionPill(
    layout: LifeLineLayout | null,
    selectedPersonId: string | null,
    currentRootId: string | null,
    onSetRoot: (personId: string) => void,
    outOfTreeLabel?: string,
  ): void {
    if (!selectedPersonId || selectedPersonId === currentRootId || !layout) {
      this.vp.setSelectionPill(null);
      return;
    }

    const found = layout.individuals.find((ind) => ind.id === selectedPersonId);
    if (found) {
      this.vp.setSelectionPill({
        label: formatPersonName(found.person, this.messages.unnamed),
        meta: this.messages.generationLabel(found.generation),
        ...(found.id !== currentRootId
          ? {
              actionLabel: this.messages.setAsRoot,
              onAction: () => onSetRoot(found.id),
            }
          : {}),
      });
      return;
    }

    if (selectedPersonId !== currentRootId) {
      this.vp.setSelectionPill({
        label: outOfTreeLabel || this.messages.selectedPersonFallback,
        actionLabel: this.messages.setAsRoot,
        onAction: () => onSetRoot(selectedPersonId),
      });
      return;
    }

    this.vp.setSelectionPill(null);
  }

  /** Disconnects observers, detaches viewport listeners, and removes DOM nodes on teardown. */
  destroy(): void {
    this.vp.destroy();
    this.fallbackContainer?.remove();
  }
}
