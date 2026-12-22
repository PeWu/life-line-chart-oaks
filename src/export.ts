/**
 * CSP-safe standalone exports (`svg`, `png`, `pdf`, `print-html`) rendered on light paper.
 */

import type { ExportFormat, ExportOptions, ExportResult, SimpleData } from '@oaksjs/plugin';
import { escapeHtml } from '@oaksjs/plugin/helpers';
import { jsPDF } from 'jspdf';
import type { LifeLineMessages } from './i18n.js';
import { buildLifeLineLayout } from './layout.js';
import { renderLifeLineChart } from './renderer.js';
import type { PluginSettings } from './settings.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_EXPORT_DIM = 100;

export interface ExportLifeLineParams {
  data: SimpleData;
  rootPersonId: string;
  settings: PluginSettings;
  locale: string;
  messages: LifeLineMessages;
  format: ExportFormat;
  options?: ExportOptions;
}

function normalizeExportScale(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 2;
}

/** Builds a clean, light-paper standalone SVG string for the active chart. */
export function buildStandaloneSvg(params: Omit<ExportLifeLineParams, 'format' | 'options'>): {
  svg: string;
  width: number;
  height: number;
} {
  const lightLayout = buildLifeLineLayout(params.data, params.rootPersonId, {
    chartType: params.settings.chartType,
    generations: params.settings.generations,
    colorScheme: params.settings.colorScheme,
    orientation: params.settings.orientation,
    flipAxis: params.settings.flipAxis,
    compactLayout: params.settings.compactLayout,
    estimateMissingDates: params.settings.estimateMissingDates,
    theme: 'light',
  });

  if (!lightLayout) {
    throw new Error('No life line chart available to export.');
  }

  const offscreenSvg = document.createElementNS(SVG_NS, 'svg');
  const { width, height } = renderLifeLineChart(offscreenSvg, lightLayout, {
    theme: 'light',
    selectedPersonId: null,
    showDates: params.settings.showDates,
    showMarriageDates: params.settings.showMarriageDates,
    messages: params.messages,
    forExport: true,
  });

  const safeW = Math.max(MIN_EXPORT_DIM, Math.ceil(width));
  const safeH = Math.max(MIN_EXPORT_DIM, Math.ceil(height));
  offscreenSvg.setAttribute('role', 'img');
  offscreenSvg.setAttribute('aria-label', params.messages.title);
  offscreenSvg.setAttribute('xmlns', SVG_NS);
  offscreenSvg.setAttribute('width', String(safeW));
  offscreenSvg.setAttribute('height', String(safeH));
  offscreenSvg.setAttribute('viewBox', `0 0 ${safeW} ${safeH}`);

  return {
    svg: new XMLSerializer().serializeToString(offscreenSvg),
    width: safeW,
    height: safeH,
  };
}

/** Rasterizes a standalone SVG string onto a white-backed HTMLCanvasElement (capped at 4096px/side). */
async function rasterizeSvgToCanvas(
  svgStr: string,
  width: number,
  height: number,
  scale: number,
): Promise<HTMLCanvasElement> {
  const effectiveScale = Math.min(scale, 4096 / width, 4096 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * effectiveScale));
  canvas.height = Math.max(1, Math.round(height * effectiveScale));
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) {
    throw new Error('Canvas 2D context unavailable for chart export');
  }
  ctx2d.fillStyle = '#ffffff';
  ctx2d.fillRect(0, 0, canvas.width, canvas.height);

  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve();
      };
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  return canvas;
}

/** Exports the Life Line Chart in SVG, PNG, PDF, or printable HTML format. */
export async function exportLifeLineChart(params: ExportLifeLineParams): Promise<ExportResult> {
  const { format, options, locale, messages } = params;

  if (format === 'svg') {
    const { svg } = buildStandaloneSvg(params);
    return {
      mimeType: 'image/svg+xml',
      data: svg,
      filename: 'life-line-chart.svg',
    };
  }

  if (format === 'png') {
    const scale = normalizeExportScale(options?.scale);
    const { svg, width, height } = buildStandaloneSvg(params);
    const canvas = await rasterizeSvgToCanvas(svg, width, height, scale);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'),
    );
    return {
      mimeType: 'image/png',
      data: await blob.arrayBuffer(),
      filename: 'life-line-chart.png',
    };
  }

  if (format === 'pdf') {
    const scale = normalizeExportScale(options?.scale);
    const { svg, width, height } = buildStandaloneSvg(params);
    const canvas = await rasterizeSvgToCanvas(svg, width, height, scale);
    const imgData = canvas.toDataURL('image/png');
    const orientation = canvas.width >= canvas.height ? 'l' : 'p';
    const pdf = new jsPDF({
      orientation,
      unit: 'px',
      format: [canvas.width, canvas.height],
    });
    pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
    return {
      mimeType: 'application/pdf',
      data: pdf.output('arraybuffer'),
      filename: 'life-line-chart.pdf',
    };
  }

  if (format === 'print-html') {
    const { svg } = buildStandaloneSvg(params);
    const lang = locale.toLowerCase().startsWith('pl') ? 'pl' : 'en';
    const title = escapeHtml(messages.printTitle);
    return {
      mimeType: 'text/html',
      data: `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${title}</title><style>@page{margin:10mm;}body{margin:0;display:flex;justify-content:center;align-items:flex-start;background:#fff;}svg{max-width:100%;height:auto;}</style></head><body>${svg}</body></html>`,
      filename: 'life-line-chart.html',
    };
  }

  throw new Error(`Unsupported export format: ${String(format)}`);
}
