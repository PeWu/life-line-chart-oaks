/**
 * SVG renderer for the time-scaled Life Line Chart.
 * Draws chronological gridlines, marriage connections, parent–child links,
 * individual lifespan bars with estimated-date styling, and non-overlapping labels.
 */

import type { SimpleIndividual, ThemeMode } from '@oaksjs/plugin';
import { getThemePalette } from './colors.js';
import { formatYear } from '@oaksjs/plugin/helpers';
import { formatLifespanLabel } from './dates.js';
import type { LifeLineMessages } from './i18n.js';
import {
  laneToCrossCoord,
  yearToAxisCoord,
  type LayoutIndividual,
  type LifeLineLayout,
} from './layout.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BAR_THICKNESS = 10;
const HIT_PADDING = 8;

export interface RenderOptions {
  theme: ThemeMode;
  selectedPersonId: string | null;
  showDates: boolean;
  showMarriageDates: boolean;
  messages: LifeLineMessages;
  forExport?: boolean;
}

export interface RenderCallbacks {
  onSelectPerson?: (personId: string) => void;
  onFocusPerson?: (personId: string) => void;
}

interface Box2D {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/** Formats a person's display name with localized fallback (`N.N.`). */
export function formatPersonName(person: SimpleIndividual, unnamed: string): string {
  const full =
    (person.name.full ?? '').trim() ||
    `${person.name.given ?? ''} ${person.name.surname ?? ''}`.trim();
  return full || unnamed;
}

/** Truncates overly long names cleanly for compact chart labels. */
function truncateLabel(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function boxesOverlap(a: Box2D, b: Box2D, pad = 2): boolean {
  return !(a.x2 + pad < b.x1 || b.x2 + pad < a.x1 || a.y2 + pad < b.y1 || b.y2 + pad < a.y1);
}

/**
 * Renders the full `LifeLineLayout` into `svgEl` and returns `{ width, height }`.
 */
export function renderLifeLineChart(
  svgEl: SVGSVGElement,
  layout: LifeLineLayout,
  options: RenderOptions,
  callbacks: RenderCallbacks = {},
): { width: number; height: number } {
  const palette = getThemePalette(options.forExport ? 'light' : options.theme);
  const isVertical = layout.orientation === 'vertical';

  svgEl.replaceChildren();
  svgEl.setAttribute('width', String(layout.width));
  svgEl.setAttribute('height', String(layout.height));
  svgEl.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);

  // Background
  svgEl.append(
    createSvgEl('rect', {
      class: 'llc-bg',
      x: 0,
      y: 0,
      width: layout.width,
      height: layout.height,
      fill: options.forExport ? '#ffffff' : palette.background,
    }),
  );

  // 1. Chronological gridlines and year axis labels
  const gridGroup = createSvgEl('g', { class: 'llc-grid', 'aria-hidden': 'true' });
  const majorStep = layout.tickStep * (layout.tickStep <= 10 ? 5 : 2);

  for (const year of layout.ticks) {
    const pos = yearToAxisCoord(layout, year);
    const isMajor = year % majorStep === 0;
    const stroke = isMajor ? palette.gridLineMajor : palette.gridLine;
    const strokeWidth = isMajor ? 1.1 : 0.75;

    if (isVertical) {
      gridGroup.append(
        createSvgEl('line', {
          x1: layout.marginLeft - 10,
          y1: pos,
          x2: layout.width - layout.marginRight + 10,
          y2: pos,
          stroke,
          'stroke-width': strokeWidth,
          ...(isMajor ? {} : { 'stroke-dasharray': '3 3' }),
        }),
      );

      // Left axis label
      const leftLabel = createSvgEl('text', {
        x: layout.marginLeft - 16,
        y: pos + 4,
        'text-anchor': 'end',
        fill: palette.axisText,
        'font-size': isMajor ? 11.5 : 10.5,
        'font-weight': isMajor ? '600' : '400',
        'font-family': 'system-ui, -apple-system, sans-serif',
      });
      leftLabel.textContent = String(year);
      gridGroup.append(leftLabel);

      // Right axis label (helpful on wide charts)
      const rightLabel = createSvgEl('text', {
        x: layout.width - layout.marginRight + 16,
        y: pos + 4,
        'text-anchor': 'start',
        fill: palette.axisText,
        'font-size': isMajor ? 11.5 : 10.5,
        'font-weight': isMajor ? '600' : '400',
        'font-family': 'system-ui, -apple-system, sans-serif',
      });
      rightLabel.textContent = String(year);
      gridGroup.append(rightLabel);
    } else {
      gridGroup.append(
        createSvgEl('line', {
          x1: pos,
          y1: layout.marginTop - 10,
          x2: pos,
          y2: layout.height - layout.marginBottom + 10,
          stroke,
          'stroke-width': strokeWidth,
          ...(isMajor ? {} : { 'stroke-dasharray': '3 3' }),
        }),
      );

      // Top axis label
      const topLabel = createSvgEl('text', {
        x: pos,
        y: layout.marginTop - 16,
        'text-anchor': 'middle',
        fill: palette.axisText,
        'font-size': isMajor ? 11.5 : 10.5,
        'font-weight': isMajor ? '600' : '400',
        'font-family': 'system-ui, -apple-system, sans-serif',
      });
      topLabel.textContent = String(year);
      gridGroup.append(topLabel);

      // Bottom axis label
      const bottomLabel = createSvgEl('text', {
        x: pos,
        y: layout.height - layout.marginBottom + 24,
        'text-anchor': 'middle',
        fill: palette.axisText,
        'font-size': isMajor ? 11.5 : 10.5,
        'font-weight': isMajor ? '600' : '400',
        'font-family': 'system-ui, -apple-system, sans-serif',
      });
      bottomLabel.textContent = String(year);
      gridGroup.append(bottomLabel);
    }
  }
  svgEl.append(gridGroup);

  const indById = new Map<string, LayoutIndividual>(layout.individuals.map((i) => [i.id, i]));

  // 2. Family marriage ties and parent–child links
  const connGroup = createSvgEl('g', { class: 'llc-connectors', 'aria-hidden': 'true' });

  for (const fam of layout.families) {
    const husb = fam.husbId ? indById.get(fam.husbId) : undefined;
    const wife = fam.wifeId ? indById.get(fam.wifeId) : undefined;
    const mAxis = yearToAxisCoord(layout, fam.marriageYear);
    const anchorCross = laneToCrossCoord(layout, fam.anchorLane);

    // Draw marriage bar between spouses
    if (husb && wife) {
      const hCross = laneToCrossCoord(layout, husb.lane);
      const wCross = laneToCrossCoord(layout, wife.lane);

      if (isVertical) {
        connGroup.append(
          createSvgEl('line', {
            class: 'llc-marriage-line',
            x1: hCross,
            y1: mAxis,
            x2: wCross,
            y2: mAxis,
            stroke: palette.marriageStroke,
            'stroke-width': 2,
            ...(fam.marriageEstimated ? { 'stroke-dasharray': '4 3' } : {}),
          }),
        );
      } else {
        connGroup.append(
          createSvgEl('line', {
            class: 'llc-marriage-line',
            x1: mAxis,
            y1: hCross,
            x2: mAxis,
            y2: wCross,
            stroke: palette.marriageStroke,
            'stroke-width': 2,
            ...(fam.marriageEstimated ? { 'stroke-dasharray': '4 3' } : {}),
          }),
        );
      }

      if (options.showMarriageDates) {
        const mx = isVertical ? anchorCross : mAxis;
        const my = isVertical ? mAxis : anchorCross;
        connGroup.append(
          createSvgEl('circle', {
            class: 'llc-marriage-ring',
            cx: mx,
            cy: my,
            r: 4,
            fill: palette.marriageFill,
            stroke: palette.marriageStroke,
            'stroke-width': 1.6,
          }),
        );

        const marriageLabel = formatYear(fam.marriageDate, { locale: options.messages.locale });
        if (marriageLabel) {
          const mText = createSvgEl('text', {
            x: isVertical ? mx : mx + 6,
            y: isVertical ? my - 7 : my - 6,
            'text-anchor': isVertical ? 'middle' : 'start',
            fill: palette.labelSubtext,
            'font-size': 9.5,
            'font-family': 'system-ui, -apple-system, sans-serif',
            'paint-order': 'stroke',
            stroke: options.forExport ? '#ffffff' : palette.labelHalo,
            'stroke-width': 3,
          });
          mText.textContent = `${options.messages.marriagePrefix}${marriageLabel}`;
          connGroup.append(mText);
        }
      }
    }

    // Draw parent–child smooth Bezier links from marriage anchor to each child's birth
    for (const cid of fam.childrenIds) {
      const child = indById.get(cid);
      if (!child) continue;
      const childCross = laneToCrossCoord(layout, child.lane);
      const childBirthAxis = yearToAxisCoord(layout, child.lifespan.startYear);

      let d: string;
      if (isVertical) {
        const midY = (mAxis + childBirthAxis) / 2;
        d = `M ${anchorCross} ${mAxis} C ${anchorCross} ${midY}, ${childCross} ${midY}, ${childCross} ${childBirthAxis}`;
      } else {
        const midX = (mAxis + childBirthAxis) / 2;
        d = `M ${mAxis} ${anchorCross} C ${midX} ${anchorCross}, ${midX} ${childCross}, ${childBirthAxis} ${childCross}`;
      }

      connGroup.append(
        createSvgEl('path', {
          class: 'llc-parent-child-link',
          d,
          fill: 'none',
          stroke: palette.connectorStroke,
          'stroke-width': 1.4,
          'stroke-opacity': 0.85,
        }),
      );
    }
  }
  svgEl.append(connGroup);

  // 3. Individual lifelines
  const linesGroup = createSvgEl('g', { class: 'llc-lifelines' });
  const labelsGroup = createSvgEl('g', { class: 'llc-labels', 'aria-hidden': 'true' });
  const placedBoxes: Box2D[] = [];

  for (const ind of layout.individuals) {
    const cross = laneToCrossCoord(layout, ind.lane);
    const a1 = yearToAxisCoord(layout, ind.lifespan.startYear);
    const a2 = yearToAxisCoord(layout, ind.lifespan.endYear);
    const axisMin = Math.min(a1, a2);
    const axisMax = Math.max(a1, a2);
    const spanPx = Math.max(8, axisMax - axisMin);

    const name = formatPersonName(ind.person, options.messages.unnamed);
    const datesStr = formatLifespanLabel(ind.lifespan, options.messages);
    const genStr = options.messages.generationLabel(ind.generation);
    const isSelected = !options.forExport && options.selectedPersonId === ind.id;

    const personGroup = createSvgEl('g', {
      class: `llc-person${isSelected ? ' is-selected' : ''}${ind.isRoot ? ' is-root' : ''}`,
      'data-person-id': ind.id,
      ...(options.forExport
        ? {}
        : { role: 'button', tabindex: '0', 'aria-pressed': isSelected ? 'true' : 'false' }),
      'aria-label': `${name}, ${datesStr} (${genStr})`,
    });

    const titleEl = createSvgEl('title');
    titleEl.textContent = `${name}\n${datesStr} · ${genStr}`;
    personGroup.append(titleEl);

    const barX = isVertical ? cross - BAR_THICKNESS / 2 : axisMin;
    const barY = isVertical ? axisMin : cross - BAR_THICKNESS / 2;
    const barW = isVertical ? BAR_THICKNESS : spanPx;
    const barH = isVertical ? spanPx : BAR_THICKNESS;

    // Generous transparent hit target for easy selection
    personGroup.append(
      createSvgEl('rect', {
        class: 'llc-hit-target',
        x: barX - HIT_PADDING,
        y: barY - HIT_PADDING,
        width: barW + HIT_PADDING * 2,
        height: barH + HIT_PADDING * 2,
        rx: 6,
        fill: 'transparent',
      }),
    );

    // Selection highlight ring (always present in DOM so `updateChartSelection` can toggle it cleanly)
    const selRing = createSvgEl('rect', {
      class: 'llc-selection-ring',
      x: barX - 4,
      y: barY - 4,
      width: barW + 8,
      height: barH + 8,
      rx: 7,
      fill: 'none',
      stroke: palette.selectionStroke,
      'stroke-width': 2.5,
      visibility: isSelected ? 'visible' : 'hidden',
    });
    personGroup.append(selRing);

    // Subtle neutral contrast ring for the root person
    if (ind.isRoot) {
      personGroup.append(
        createSvgEl('rect', {
          class: 'llc-root-ring',
          x: barX - 2,
          y: barY - 2,
          width: barW + 4,
          height: barH + 4,
          rx: 6,
          fill: 'none',
          stroke: palette.rootRing,
          'stroke-width': 1.5,
          'stroke-opacity': 0.7,
        }),
      );
    }

    // Main lifespan bar
    const hasEstimatedEnd = ind.lifespan.birthEstimated || ind.lifespan.deathEstimated;
    personGroup.append(
      createSvgEl('rect', {
        class: 'llc-bar',
        x: barX,
        y: barY,
        width: barW,
        height: barH,
        rx: BAR_THICKNESS / 2,
        fill: ind.color,
        'fill-opacity': hasEstimatedEnd ? 0.82 : 0.94,
        ...(ind.lifespan.birthEstimated && ind.lifespan.deathEstimated
          ? { stroke: ind.color, 'stroke-width': 1.2, 'stroke-dasharray': '4 2' }
          : {}),
      }),
    );

    // Birth endpoint marker (filled dot for known birth, hollow ring for estimated birth)
    const bx = isVertical ? cross : a1;
    const by = isVertical ? a1 : cross;
    personGroup.append(
      createSvgEl('circle', {
        class: 'llc-birth-marker',
        cx: bx,
        cy: by,
        r: 3.5,
        fill: ind.lifespan.birthEstimated ? palette.marriageFill : ind.color,
        stroke: ind.color,
        'stroke-width': 1.8,
      }),
    );

    // Death endpoint marker (solid tick for known death, dashed cap for estimated)
    const dx = isVertical ? cross : a2;
    const dy = isVertical ? a2 : cross;
    if (!ind.lifespan.stillAlive) {
      if (isVertical) {
        personGroup.append(
          createSvgEl('line', {
            class: 'llc-death-marker',
            x1: dx - 5,
            y1: dy,
            x2: dx + 5,
            y2: dy,
            stroke: ind.color,
            'stroke-width': 2,
            ...(ind.lifespan.deathEstimated ? { 'stroke-dasharray': '2 2' } : {}),
          }),
        );
      } else {
        personGroup.append(
          createSvgEl('line', {
            class: 'llc-death-marker',
            x1: dx,
            y1: dy - 5,
            x2: dx,
            y2: dy + 5,
            stroke: ind.color,
            'stroke-width': 2,
            ...(ind.lifespan.deathEstimated ? { 'stroke-dasharray': '2 2' } : {}),
          }),
        );
      }
    }

    // Event wiring (only when interactive, not during static export)
    if (!options.forExport) {
      personGroup.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation();
        if (e.detail >= 2) {
          callbacks.onFocusPerson?.(ind.id);
        } else {
          callbacks.onSelectPerson?.(ind.id);
        }
      });
      personGroup.addEventListener('dblclick', (e: MouseEvent) => {
        e.stopPropagation();
        callbacks.onFocusPerson?.(ind.id);
      });
      personGroup.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Enter') callbacks.onFocusPerson?.(ind.id);
          else callbacks.onSelectPerson?.(ind.id);
        }
      });
    }

    linesGroup.append(personGroup);

    // 4. Non-overlapping label placement
    const shortName = truncateLabel(name, isVertical ? 18 : 26);
    const estTextW = Math.max(
      44,
      shortName.length * 6.4,
      options.showDates ? datesStr.length * 5.8 : 0,
    );
    const labelH = options.showDates ? 26 : 14;

    let labelX: number;
    let labelY: number;
    let anchor: 'start' | 'middle' | 'end' = 'middle';

    if (isVertical) {
      labelX = cross;
      // Place label just before the start of the bar (above in normal mode, below if flipped)
      labelY = layout.flipAxis ? axisMax + 14 : axisMin - (options.showDates ? 16 : 6);
      anchor = 'middle';

      // Greedy collision avoidance: nudge vertically along the bar if overlapping another label
      const makeBox = (y: number): Box2D => ({
        x1: labelX - estTextW / 2,
        y1: y - 11,
        x2: labelX + estTextW / 2,
        y2: y + (options.showDates ? 14 : 3),
      });

      const candidates = [
        labelY,
        axisMin + 14,
        (axisMin + axisMax) / 2,
        axisMax + 14,
        axisMin - 30,
      ];
      let chosenY = labelY;
      for (const cy of candidates) {
        const box = makeBox(cy);
        if (!placedBoxes.some((b) => boxesOverlap(b, box))) {
          chosenY = cy;
          placedBoxes.push(box);
          break;
        }
      }
      labelY = chosenY;
    } else {
      labelX = axisMin + 2;
      labelY = cross - BAR_THICKNESS / 2 - (options.showDates ? 14 : 5);
      anchor = 'start';

      const makeBox = (x: number, y: number): Box2D => ({
        x1: x,
        y1: y - 11,
        x2: x + estTextW,
        y2: y + (options.showDates ? 13 : 3),
      });

      const candidates: Array<[number, number]> = [
        [labelX, labelY],
        [labelX, cross + BAR_THICKNESS / 2 + 13],
        [axisMax + 8, cross + 4],
      ];
      for (const [cx, cy] of candidates) {
        const box = makeBox(cx, cy);
        if (!placedBoxes.some((b) => boxesOverlap(b, box))) {
          labelX = cx;
          labelY = cy;
          placedBoxes.push(box);
          break;
        }
      }
    }

    const haloColor = options.forExport ? '#ffffff' : palette.labelHalo;

    const nameText = createSvgEl('text', {
      class: 'llc-label-name',
      x: labelX,
      y: labelY,
      'text-anchor': anchor,
      fill: palette.labelText,
      'font-size': 11,
      'font-weight': ind.isRoot ? '700' : '600',
      'font-family': 'system-ui, -apple-system, sans-serif',
      'paint-order': 'stroke',
      stroke: haloColor,
      'stroke-width': 3.5,
      'stroke-linejoin': 'round',
    });
    nameText.textContent = shortName;
    labelsGroup.append(nameText);

    if (options.showDates) {
      const dateText = createSvgEl('text', {
        class: 'llc-label-dates',
        x: labelX,
        y: labelY + 12,
        'text-anchor': anchor,
        fill: palette.labelSubtext,
        'font-size': 9.5,
        'font-family': 'system-ui, -apple-system, sans-serif',
        'paint-order': 'stroke',
        stroke: haloColor,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      });
      dateText.textContent = datesStr;
      labelsGroup.append(dateText);
    }
  }

  svgEl.append(linesGroup);
  svgEl.append(labelsGroup);

  return { width: layout.width, height: layout.height };
}

/** Updates selection highlight state in place without re-rendering the entire chart. */
export function updateChartSelection(svgEl: SVGSVGElement, selectedPersonId: string | null): void {
  const nodes = svgEl.querySelectorAll<SVGGElement>('.llc-person');
  for (const node of nodes) {
    const id = node.getAttribute('data-person-id');
    const selected = Boolean(selectedPersonId && id === selectedPersonId);
    node.classList.toggle('is-selected', selected);
    node.setAttribute('aria-pressed', selected ? 'true' : 'false');
    const ring = node.querySelector<SVGRectElement>('.llc-selection-ring');
    if (ring) {
      ring.setAttribute('visibility', selected ? 'visible' : 'hidden');
    }
  }
}
