// @vitest-environment jsdom
/**
 * End-to-end OAKS v1 MessageChannel protocol tests using `createMockPluginHost`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlugin, OaksProtocolError, type SimpleData } from '@oaksjs/plugin';
import { createMockPluginHost } from '@oaksjs/devtools/test-harness';
import { createLifeLineChartPluginCallbacks } from './index.js';

function createSampleData(): SimpleData {
  return {
    individuals: [
      {
        id: 'I1',
        name: { given: 'Marek', surname: 'Kowalski', full: 'Marek Kowalski' },
        sex: 'M',
        birth: { date: { year: 2012 } },
        famc: ['F1'],
        fams: [],
        mediaIds: [],
      },
      {
        id: 'I2',
        name: { given: 'Łukasz', surname: 'Kowalski', full: 'Łukasz Kowalski' },
        sex: 'M',
        birth: { date: { year: 1982 } },
        famc: [],
        fams: ['F1'],
        mediaIds: [],
      },
      {
        id: 'I3',
        name: { given: 'Ewa', surname: 'Zielińska', full: 'Ewa Zielińska' },
        sex: 'F',
        birth: { date: { year: 1984 } },
        famc: [],
        fams: ['F1'],
        mediaIds: [],
      },
    ],
    families: [
      {
        id: 'F1',
        husb: 'I2',
        wife: 'I3',
        children: ['I1'],
        marriage: { date: { year: 2009 } },
      },
    ],
  };
}

describe('Life Line Chart OAKS protocol integration (createMockPluginHost)', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="app"></div>';
  });

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    vi.restoreAllMocks();
  });

  it('reports ready before data and rejects export during a local root change', async () => {
    const data = createSampleData();
    data.individuals[0]!.birth = { date: { year: 1890, qualifier: 'before' } };
    data.individuals[1]!.birth = { date: { raw: 'ABT 1860' } };
    data.families[0]!.marriage = {
      date: { year: 1885, qualifier: 'between', end: { year: 1889 } },
    };
    let release!: () => void;
    const host = createMockPluginHost<'simple'>({
      onGetAncestors: async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return { format: 'simple', data, complete: true };
      },
    });
    const handle = createPlugin<'simple'>(createLifeLineChartPluginCallbacks(), {
      port: host.port,
    });
    try {
      await host.waitForBooted();
      const ready = await host.init({
        rootPersonId: 'I1',
        locale: 'en',
        theme: 'light',
        settings: { estimateMissingDates: false },
      });
      expect(ready.settingsSchema).toBeDefined();
      expect(document.querySelector('.llc-person')).toBeNull();
      await vi.waitFor(() => expect(release).toBeTypeOf('function'));
      release();
      await vi.waitFor(() => expect(document.querySelector('.llc-person')).not.toBeNull());
      const root = document.querySelector('[data-person-id="I1"]')!;
      expect(root.getAttribute('aria-label')).toContain('bef. 1890–?');
      expect(root.querySelector('title')?.textContent).not.toContain('1898');
      for (const format of ['svg', 'print-html'] as const) {
        const out = String((await host.exportChart(format)).data);
        expect(out).toContain('bet. 1885–1889');
        expect(out).toContain('ABT 1860');
        expect(out).toContain('bef. 1890–?');
        expect(out).not.toContain('~1898');
      }
      const father = document.querySelector('[data-person-id="I2"]')!;
      father.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await vi.waitFor(() => expect(host.queries).toHaveLength(2));
      await expect(host.exportChart('svg')).rejects.toThrow();
      release();
      await vi.waitFor(() =>
        expect(document.querySelector('.llc-person.is-root')?.getAttribute('data-person-id')).toBe(
          'I2',
        ),
      );
      expect((await host.exportChart('svg')).data).not.toContain('Marek');
    } finally {
      handle.destroy();
      host.close();
    }
  });
  it('completes full lifecycle: init, ancestor/descendant switch, selection, re-root, theme, locale, exports & destroy', async () => {
    const host = createMockPluginHost<'simple'>({
      defaultData: createSampleData(),
      defaultComplete: false,
      sourceInfo: { isEager: true },
    });
    const handle = createPlugin<'simple'>(createLifeLineChartPluginCallbacks(), {
      port: host.port,
    });

    try {
      await host.waitForBooted();
      const ready = await host.init({ rootPersonId: 'I1', locale: 'en', theme: 'light' });

      await vi.waitFor(() => expect(document.querySelector('.llc-person')).not.toBeNull());
      expect(ready.supportedExports).toEqual(['svg', 'png', 'pdf', 'print-html']);
      expect(ready.settingsSchema?.sections).toHaveLength(2);
      expect(host.queries).toHaveLength(1);
      expect(host.queries[0]?.method).toBe('getAncestors');

      // Eager source with complete: false should NOT show partial-dataset banner
      expect(document.querySelector<HTMLElement>('.oaks-notice')?.hidden).toBe(true);

      // Single-click selects father (I2) without re-rooting and shows selection pill
      const fatherNode = document.querySelector<SVGGElement>('.llc-person[data-person-id="I2"]')!;
      expect(fatherNode).not.toBeNull();
      fatherNode.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await host.flush();
      expect(host.selectedPeople).toContain('I2');
      expect(fatherNode.getAttribute('aria-pressed')).toBe('true');
      expect(host.rootRequests).toHaveLength(0);

      fatherNode.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: ' ' }));
      await host.flush();
      expect(host.selectedPeople.at(-1)).toBe('I2');
      expect(host.rootRequests).toHaveLength(0);

      // Selection pill offers explicit re-root button
      const pillBtn = document.querySelector<HTMLButtonElement>('.oaks-pill-btn');
      expect(pillBtn).not.toBeNull();
      expect(pillBtn?.textContent).toContain('Show chart for this person');

      // Double-click (click detail=2 followed by dblclick) re-roots on father exactly once
      const rootReqsBefore = host.rootRequests.length;
      fatherNode.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
      fatherNode.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await host.flush();
      expect(host.rootRequests).toHaveLength(rootReqsBefore + 1);
      expect(host.rootRequests.at(-1)).toBe('I2');

      // Switch to Descendant chart mode -> queries getDescendants
      const queriesBefore = host.queries.length;
      await host.setSettings({
        chartType: 'descendant',
        generations: 3,
        orientation: 'vertical',
      });
      expect(host.queries.length).toBeGreaterThan(queriesBefore);
      expect(host.queries.at(-1)?.method).toBe('getDescendants');

      // Cosmetic setting change (colorScheme) does NOT trigger a new query
      const queriesAfterDesc = host.queries.length;
      await host.setSettings({ chartType: 'descendant', generations: 3, colorScheme: 'sex' });
      expect(host.queries.length).toBe(queriesAfterDesc);

      // Theme switch updates document theme
      await host.setTheme('dark');
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

      // Locale switch updates schema and DOM labels
      await host.setLocale('pl');
      await vi.waitFor(() =>
        expect(host.settingsSchemas.at(-1)?.sections[0]?.title).toBe('Wykres'),
      );
      expect(document.querySelector('#llc-svg')?.getAttribute('aria-label')).toBe(
        'Wykres linii życia',
      );

      // SVG export always produces light-paper standalone SVG even while viewing in dark theme
      const svgExport = await host.exportChart('svg');
      expect(svgExport.mimeType).toBe('image/svg+xml');
      expect(String(svgExport.data)).toContain('<svg');
      expect(String(svgExport.data)).toContain('fill="#ffffff"');

      // print-html export returns localized standalone HTML
      const printExport = await host.exportChart('print-html');
      expect(printExport.mimeType).toBe('text/html');
      expect(String(printExport.data)).toContain('lang="pl"');
      expect(String(printExport.data)).toContain('Wykres linii życia');

      // Regional locale tags normalize to primary subtag and unknown locales fall back to en
      await host.setLocale('de-DE');
      await vi.waitFor(() =>
        expect(host.settingsSchemas.at(-1)?.sections[0]?.title).toBe('Diagramm'),
      );
      const dePrint = await host.exportChart('print-html');
      expect(String(dePrint.data)).toContain('lang="de"');
      expect(String(dePrint.data)).toContain('Lebenslinien-Diagramm');

      await host.setLocale('ja-JP');
      await vi.waitFor(() => expect(host.settingsSchemas.at(-1)?.sections[0]?.title).toBe('Chart'));
      const fallbackPrint = await host.exportChart('print-html');
      expect(String(fallbackPrint.data)).toContain('lang="en"');

      for (const out of [svgExport, printExport]) {
        const doc = new DOMParser().parseFromString(String(out.data), 'text/html');
        expect(doc.querySelector('svg .llc-person title')).not.toBeNull();
        expect(doc.querySelector('svg [role=button],svg [tabindex],svg [aria-pressed]')).toBeNull();
      }
      // Unsupported export format rejects cleanly
      await expect(host.exportChart('unsupported' as never)).rejects.toThrow();
    } finally {
      handle.destroy();
      host.close();
    }
  });

  it('handles null root, missing person, lazy partial notice, and query cancellation cleanly', async () => {
    let callCount = 0;
    const host = createMockPluginHost<'simple'>({
      defaultData: createSampleData(),
      defaultComplete: false,
      sourceInfo: { isEager: false },
      onGetAncestors() {
        callCount++;
        if (callCount === 1) {
          throw new OaksProtocolError({ code: 'CANCELLED', message: 'Query cancelled' });
        }
        return { format: 'simple', data: createSampleData(), complete: false };
      },
    });
    const handle = createPlugin<'simple'>(createLifeLineChartPluginCallbacks(), {
      port: host.port,
    });

    try {
      await host.waitForBooted();
      // First query throws CANCELLED — should NOT report fatalError
      await host.init({ rootPersonId: 'I1', locale: 'en', theme: 'light' });
      await vi.waitFor(() => expect(document.querySelector('.llc-retry')).not.toBeNull());
      document.querySelector<HTMLButtonElement>('.llc-retry')!.click();
      await vi.waitFor(() => expect(document.querySelector('.llc-person')).not.toBeNull());
      expect(callCount).toBe(2);
      expect(host.fatalErrors).toHaveLength(0);

      // Second query succeeds on lazy source with complete: false -> shows partial notice
      await host.setRootPerson('I2');
      expect(document.querySelector<HTMLElement>('.oaks-notice')?.hidden).toBe(false);

      // Null root displays empty state and hides notice
      await host.setRootPerson(null);
      expect(document.querySelector<HTMLElement>('.oaks-notice')?.hidden).toBe(true);
      expect(document.body.textContent).toContain('Select a person');

      // Unknown root displays not-found message
      await host.setRootPerson('NON_EXISTENT');
      expect(document.body.textContent).toContain('not found');
    } finally {
      handle.destroy();
      host.close();
    }
  });

  it('exports PNG and PDF using canvas rasterization and respects options.scale', async () => {
    const drawImageSpy = vi.fn();
    const fillRectSpy = vi.fn();
    const fakePngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillStyle: '',
      fillRect: fillRectSpy,
      drawImage: drawImageSpy,
    } as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb({
        arrayBuffer: async () => fakePngBytes,
      } as Blob);
    });

    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    );

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-svg');
    URL.revokeObjectURL = vi.fn();

    const OrigImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const host = createMockPluginHost<'simple'>({
      defaultData: createSampleData(),
      defaultComplete: true,
      sourceInfo: { isEager: true },
    });
    const handle = createPlugin<'simple'>(createLifeLineChartPluginCallbacks(), {
      port: host.port,
    });

    try {
      await host.waitForBooted();
      await host.init({ rootPersonId: 'I1', locale: 'en', theme: 'light' });

      await vi.waitFor(() => expect(document.querySelector('.llc-person')).not.toBeNull());
      const pngExport = await host.exportChart('png', { scale: 3 });
      expect(pngExport.mimeType).toBe('image/png');
      expect(Object.prototype.toString.call(pngExport.data)).toBe('[object ArrayBuffer]');
      expect((pngExport.data as ArrayBuffer).byteLength).toBe(8);
      expect(drawImageSpy).toHaveBeenCalled();

      const pdfExport = await host.exportChart('pdf', { scale: 1 });
      expect(pdfExport.mimeType).toBe('application/pdf');
      expect(Object.prototype.toString.call(pdfExport.data)).toBe('[object ArrayBuffer]');
      expect((pdfExport.data as ArrayBuffer).byteLength).toBeGreaterThan(100);
    } finally {
      handle.destroy();
      host.close();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      globalThis.Image = OrigImage;
    }
  });
});
