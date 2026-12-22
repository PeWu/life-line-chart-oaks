/**
 * Time-scaled Life Line Chart layout engine for Ancestor and Descendant modes.
 *
 * Inspired by `CWSchulze/life_line_chart` (`AncestorChart.py`, `DescendantChart.py`)
 * and Gramps `LifeLineChartView`:
 * - Positions every individual on a real chronological year axis.
 * - Assigns non-overlapping cross-axis lanes (horizontal X in vertical mode;
 *   vertical Y in horizontal mode).
 * - Supports lane compaction (packing non-overlapping lifespans into shared lanes
 *   with a safety year gap, mirroring `_compress_chart_ancestor_graph`).
 * - Computes marriage connectors and parent–child links.
 */

import type {
  SimpleDate,
  SimpleData,
  SimpleFamily,
  SimpleIndividual,
  ThemeMode,
} from '@oaksjs/plugin';
import { indexSimpleData } from '@oaksjs/plugin/helpers';
import { resolveLifelineColor } from './colors.js';
import { uncertain, estimateSubgraphDates, type EstimatedLifespan } from './dates.js';
import type { ChartOrientation, ChartType, ColorScheme } from './settings.js';

export interface LayoutIndividual {
  id: string;
  person: SimpleIndividual;
  generation: number;
  branchKey: string;
  isRoot: boolean;
  lane: number;
  lifespan: EstimatedLifespan;
  color: string;
}

export interface LayoutFamily {
  id: string;
  husbId?: string;
  wifeId?: string;
  childrenIds: string[];
  marriageYear: number;
  marriageDate?: SimpleDate;
  marriageEstimated: boolean;
  anchorLane: number;
}

export interface LifeLineLayout {
  chartType: ChartType;
  orientation: ChartOrientation;
  flipAxis: boolean;
  rootPersonId: string;
  individuals: LayoutIndividual[];
  families: LayoutFamily[];
  minYear: number;
  maxYear: number;
  tickStep: number;
  ticks: number[];
  laneCount: number;
  laneSpacing: number;
  pixelsPerYear: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  width: number;
  height: number;
}

export interface BuildLayoutOptions {
  chartType: ChartType;
  generations: number;
  colorScheme: ColorScheme;
  orientation: ChartOrientation;
  flipAxis: boolean;
  compactLayout: boolean;
  estimateMissingDates: boolean;
  theme: ThemeMode;
  currentYear?: number;
}

const LANE_SPACING_VERTICAL = 88;
const LANE_SPACING_HORIZONTAL = 52;
const COMPACT_YEAR_GAP = 10;

interface SubgraphSelection {
  individuals: Map<string, SimpleIndividual>;
  families: Map<string, SimpleFamily>;
  generations: Map<string, number>;
  branchKeys: Map<string, string>;
}

/** Collects ancestors up to `maxGenerations` (inclusive of generation 0 = root). */
function collectAncestors(
  data: SimpleData,
  rootId: string,
  maxGenerations: number,
): SubgraphSelection | null {
  const { peopleById, familiesById } = indexSimpleData(data);
  const root = peopleById.get(rootId);
  if (!root) return null;

  const individuals = new Map<string, SimpleIndividual>();
  const families = new Map<string, SimpleFamily>();
  const generations = new Map<string, number>();
  const branchKeys = new Map<string, string>();

  const queue: Array<{ id: string; gen: number; branch: string }> = [
    { id: rootId, gen: 0, branch: 'root' },
  ];

  while (queue.length > 0) {
    const { id, gen, branch } = queue.shift()!;
    if (individuals.has(id)) continue;
    const ind = peopleById.get(id);
    if (!ind) continue;

    individuals.set(id, ind);
    generations.set(id, gen);
    branchKeys.set(id, branch);

    if (gen >= maxGenerations - 1) continue;

    for (const fid of ind.famc) {
      const fam = familiesById.get(fid);
      if (!fam) continue;
      families.set(fid, fam);
      if (fam.husb && peopleById.has(fam.husb) && !individuals.has(fam.husb)) {
        const nextBranch = gen === 0 ? 'paternal' : branch;
        queue.push({ id: fam.husb, gen: gen + 1, branch: nextBranch });
      }
      if (fam.wife && peopleById.has(fam.wife) && !individuals.has(fam.wife)) {
        const nextBranch = gen === 0 ? 'maternal' : branch;
        queue.push({ id: fam.wife, gen: gen + 1, branch: nextBranch });
      }
    }
  }

  // Keep only families whose children include at least one selected individual
  // and at least one parent is also selected.
  for (const [fid, fam] of [...families]) {
    const hasParent =
      (fam.husb && individuals.has(fam.husb)) || (fam.wife && individuals.has(fam.wife));
    const hasChild = fam.children.some((cid) => individuals.has(cid));
    if (!hasParent || !hasChild) {
      families.delete(fid);
    }
  }

  return { individuals, families, generations, branchKeys };
}

/** Collects descendants (and their spouses) up to `maxGenerations` (inclusive of gen 0 = root). */
function collectDescendants(
  data: SimpleData,
  rootId: string,
  maxGenerations: number,
): SubgraphSelection | null {
  const { peopleById, familiesById } = indexSimpleData(data);
  const root = peopleById.get(rootId);
  if (!root) return null;

  const individuals = new Map<string, SimpleIndividual>();
  const families = new Map<string, SimpleFamily>();
  const generations = new Map<string, number>();
  const branchKeys = new Map<string, string>();

  const queue: Array<{ id: string; gen: number; branch: string }> = [
    { id: rootId, gen: 0, branch: 'root' },
  ];

  // Displaying a spouse must not consume their independent descendant path.
  const expanded = new Set<string>();
  while (queue.length > 0) {
    const { id, gen, branch } = queue.shift()!;
    if (expanded.has(id)) continue;
    expanded.add(id);
    const ind = peopleById.get(id);
    if (!ind) continue;

    individuals.set(id, ind);
    generations.set(id, gen);
    branchKeys.set(id, branch);

    if (gen >= maxGenerations - 1) continue;

    for (const fid of ind.fams) {
      const fam = familiesById.get(fid);
      if (!fam) continue;
      families.set(fid, fam);

      const spouseId = fam.husb === id ? fam.wife : fam.wife === id ? fam.husb : undefined;
      if (spouseId && peopleById.has(spouseId) && !individuals.has(spouseId)) {
        individuals.set(spouseId, peopleById.get(spouseId)!);
        generations.set(spouseId, gen);
        branchKeys.set(spouseId, branch);
      }

      for (const cid of fam.children) {
        if (peopleById.has(cid) && !expanded.has(cid)) {
          const nextBranch = gen === 0 ? `branch-${cid}` : branch;
          queue.push({ id: cid, gen: gen + 1, branch: nextBranch });
        }
      }
    }
  }

  return { individuals, families, generations, branchKeys };
}

/** Checks whether two lifespans overlap in time (with a safety gap in years). */
function lifespansOverlap(a: EstimatedLifespan, b: EstimatedLifespan, gap: number): boolean {
  return !(a.endYear + gap <= b.startYear || b.endYear + gap <= a.startYear);
}

/**
 * Assigns initial lanes for an Ancestor chart:
 * Father's subtree on the left, child in the middle, mother's subtree on the right.
 */
function assignAncestorLanes(rootId: string, selection: SubgraphSelection): Map<string, number> {
  const lanes = new Map<string, number>();
  let nextLane = 0;

  function place(id: string): number {
    const existing = lanes.get(id);
    if (existing !== undefined) return existing;

    const ind = selection.individuals.get(id);
    if (!ind) return nextLane++;

    // Reserve sentinel to prevent cycles in malformed data
    lanes.set(id, -1);

    let fatherId: string | undefined;
    let motherId: string | undefined;
    for (const fid of ind.famc) {
      const fam = selection.families.get(fid);
      if (!fam) continue;
      if (fam.husb && selection.individuals.has(fam.husb)) fatherId = fam.husb;
      if (fam.wife && selection.individuals.has(fam.wife)) motherId = fam.wife;
      if (fatherId || motherId) break;
    }

    const fatherLane = fatherId && !lanes.has(fatherId) ? place(fatherId) : undefined;
    const myLane = nextLane++;
    lanes.set(id, myLane);
    const motherLane = motherId && !lanes.has(motherId) ? place(motherId) : undefined;

    // Note: myLane is naturally between father's subtree (left) and mother's subtree (right)
    void fatherLane;
    void motherLane;
    return myLane;
  }

  place(rootId);

  // Place any remaining individuals (e.g., secondary parent families)
  for (const id of selection.individuals.keys()) {
    if (!lanes.has(id)) {
      lanes.set(id, nextLane++);
    }
  }

  return lanes;
}

/**
 * Assigns initial lanes for a Descendant chart:
 * Root + spouse(s) are placed adjacent; children (sorted chronologically by birth year)
 * are placed recursively beneath them.
 */
function assignDescendantLanes(
  rootId: string,
  selection: SubgraphSelection,
  lifespans: Map<string, EstimatedLifespan>,
): Map<string, number> {
  const lanes = new Map<string, number>();
  let nextLane = 0;

  function place(id: string): void {
    if (lanes.has(id)) return;
    const ind = selection.individuals.get(id);
    if (!ind) return;

    // Collect families where this person is a parent
    const parentFams = ind.fams
      .map((fid) => selection.families.get(fid))
      .filter((f): f is SimpleFamily => Boolean(f));

    if (parentFams.length === 0) {
      lanes.set(id, nextLane++);
      return;
    }

    // Place person first, then each spouse adjacent, and recurse into children sorted by birth
    lanes.set(id, nextLane++);

    for (const fam of parentFams) {
      const spouseId = fam.husb === id ? fam.wife : fam.wife === id ? fam.husb : undefined;
      if (spouseId && selection.individuals.has(spouseId) && !lanes.has(spouseId)) {
        lanes.set(spouseId, nextLane++);
      }

      const sortedChildren = [...fam.children]
        .filter((cid) => selection.individuals.has(cid) && !lanes.has(cid))
        .sort((a, b) => {
          const sa = lifespans.get(a)?.startYear ?? 0;
          const sb = lifespans.get(b)?.startYear ?? 0;
          return sa - sb;
        });

      for (const cid of sortedChildren) {
        place(cid);
      }
    }
  }

  place(rootId);

  for (const id of selection.individuals.keys()) {
    if (!lanes.has(id)) {
      lanes.set(id, nextLane++);
    }
  }

  return lanes;
}

/**
 * Compacts lanes by packing non-overlapping lifespans into shared lanes while preserving
 * left-to-right ordering and avoiding any chronological collisions.
 */
function compactLanes(
  initialLanes: Map<string, number>,
  lifespans: Map<string, EstimatedLifespan>,
  rootId: string,
): Map<string, number> {
  const ordered = [...initialLanes.entries()].sort((a, b) => a[1] - b[1]);
  const rootInitial = initialLanes.get(rootId) ?? 0;

  // Separate left of root, root, and right of root so ancestor symmetry around root is preserved
  const left = ordered.filter(([id, lane]) => id !== rootId && lane < rootInitial).reverse();
  const right = ordered.filter(([id, lane]) => id !== rootId && lane > rootInitial);

  const laneOccupants = new Map<number, EstimatedLifespan[]>();
  const result = new Map<string, number>();

  function canPlace(lane: number, span: EstimatedLifespan): boolean {
    const occ = laneOccupants.get(lane);
    if (!occ) return true;
    return !occ.some((other) => lifespansOverlap(other, span, COMPACT_YEAR_GAP));
  }

  function occupy(id: string, lane: number, span: EstimatedLifespan): void {
    result.set(id, lane);
    const occ = laneOccupants.get(lane);
    if (occ) occ.push(span);
    else laneOccupants.set(lane, [span]);
  }

  const rootSpan = lifespans.get(rootId);
  if (rootSpan) {
    occupy(rootId, 0, rootSpan);
  }

  // Pack left side toward lane 0 (negative lanes: -1, -2, ...)
  for (const [id] of left) {
    const span = lifespans.get(id);
    if (!span) continue;
    let target = -1;
    while (!canPlace(target, span)) {
      target--;
    }
    occupy(id, target, span);
  }

  // Pack right side toward lane 0 (positive lanes: 1, 2, ...)
  for (const [id] of right) {
    const span = lifespans.get(id);
    if (!span) continue;
    let target = 1;
    while (!canPlace(target, span)) {
      target++;
    }
    occupy(id, target, span);
  }

  // Normalize lanes to 0..N-1
  const minLane = Math.min(...result.values());
  const normalized = new Map<string, number>();
  for (const [id, lane] of result) {
    normalized.set(id, lane - minLane);
  }
  return normalized;
}

/** Chooses a clean chronological tick step (5, 10, 20, 25, 50, or 100 years). */
export function chooseTickStep(spanYears: number): number {
  if (spanYears <= 40) return 5;
  if (spanYears <= 100) return 10;
  if (spanYears <= 220) return 20;
  if (spanYears <= 350) return 25;
  if (spanYears <= 700) return 50;
  return 100;
}

/** Maps a calendar year to its pixel coordinate along the time axis. */
export function yearToAxisCoord(layout: LifeLineLayout, year: number): number {
  const startOffset = layout.orientation === 'vertical' ? layout.marginTop : layout.marginLeft;
  const delta = layout.flipAxis ? layout.maxYear - year : year - layout.minYear;
  return startOffset + delta * layout.pixelsPerYear;
}

/** Maps a lane index (may be fractional for family anchors) to its cross-axis pixel coordinate. */
export function laneToCrossCoord(layout: LifeLineLayout, lane: number): number {
  const startOffset = layout.orientation === 'vertical' ? layout.marginLeft : layout.marginTop;
  return startOffset + (lane + 0.5) * layout.laneSpacing;
}

/** Computes the complete chronological Life Line Chart layout from `SimpleData`. */
export function buildLifeLineLayout(
  data: SimpleData,
  rootPersonId: string,
  options: BuildLayoutOptions,
): LifeLineLayout | null {
  const selection =
    options.chartType === 'ancestor'
      ? collectAncestors(data, rootPersonId, options.generations)
      : collectDescendants(data, rootPersonId, options.generations);

  if (!selection || selection.individuals.size === 0) {
    return null;
  }

  const { lifespans, marriages } = estimateSubgraphDates({
    individuals: selection.individuals,
    families: selection.families,
    generations: selection.generations,
    direction: options.chartType,
    estimateMissing: options.estimateMissingDates,
    currentYear: options.currentYear,
  });

  const rawLanes =
    options.chartType === 'ancestor'
      ? assignAncestorLanes(rootPersonId, selection)
      : assignDescendantLanes(rootPersonId, selection, lifespans);

  const finalLanes = options.compactLayout
    ? compactLanes(rawLanes, lifespans, rootPersonId)
    : rawLanes;

  const individuals: LayoutIndividual[] = [];
  let minRawYear = Infinity;
  let maxRawYear = -Infinity;
  let maxLane = 0;

  for (const [id, person] of selection.individuals) {
    const lifespan = lifespans.get(id)!;
    const lane = finalLanes.get(id) ?? 0;
    const generation = selection.generations.get(id) ?? 0;
    const branchKey = selection.branchKeys.get(id) ?? 'root';

    minRawYear = Math.min(minRawYear, lifespan.startYear);
    maxRawYear = Math.max(maxRawYear, lifespan.endYear);
    maxLane = Math.max(maxLane, lane);

    individuals.push({
      id,
      person,
      generation,
      branchKey,
      isRoot: id === rootPersonId,
      lane,
      lifespan,
      color: resolveLifelineColor({
        person,
        generation,
        branchKey,
        colorScheme: options.colorScheme,
        theme: options.theme,
      }),
    });
  }

  // Sort deterministically by lane then startYear
  individuals.sort((a, b) => a.lane - b.lane || a.lifespan.startYear - b.lifespan.startYear);

  const families: LayoutFamily[] = [];
  for (const [fid, fam] of selection.families) {
    const m = marriages.get(fid);
    if (!m) continue;
    const husbLane = fam.husb !== undefined ? finalLanes.get(fam.husb) : undefined;
    const wifeLane = fam.wife !== undefined ? finalLanes.get(fam.wife) : undefined;
    const visibleChildren = fam.children.filter((cid) => finalLanes.has(cid));
    if (husbLane === undefined && wifeLane === undefined) continue;

    const anchorLane =
      husbLane !== undefined && wifeLane !== undefined
        ? (husbLane + wifeLane) / 2
        : (husbLane ?? wifeLane ?? 0);

    minRawYear = Math.min(minRawYear, m.year);
    maxRawYear = Math.max(maxRawYear, m.year);

    families.push({
      id: fid,
      husbId: husbLane !== undefined ? fam.husb : undefined,
      wifeId: wifeLane !== undefined ? fam.wife : undefined,
      childrenIds: visibleChildren,
      marriageYear: m.year,
      marriageDate: fam.marriage?.date,
      marriageEstimated: m.estimated || uncertain(fam.marriage?.date),
      anchorLane,
    });
  }

  // Compute padded year bounds and clean axis ticks
  const rawSpan = Math.max(10, maxRawYear - minRawYear);
  const tickStep = chooseTickStep(rawSpan);
  const minYear = Math.floor((minRawYear - Math.min(10, tickStep / 2)) / tickStep) * tickStep;
  const maxYear = Math.ceil((maxRawYear + Math.min(10, tickStep / 2)) / tickStep) * tickStep;

  const ticks: number[] = [];
  for (let y = minYear; y <= maxYear; y += tickStep) {
    ticks.push(y);
  }

  const totalYears = Math.max(10, maxYear - minYear);
  // Target comfortable reading scale (at least 4.5 px/year, capped at 10 px/year for short spans)
  const pixelsPerYear = Math.max(4.5, Math.min(10, 900 / totalYears));
  const laneCount = maxLane + 1;
  const laneSpacing =
    options.orientation === 'vertical' ? LANE_SPACING_VERTICAL : LANE_SPACING_HORIZONTAL;

  const marginLeft = options.orientation === 'vertical' ? 68 : 48;
  const marginRight = options.orientation === 'vertical' ? 68 : 48;
  const marginTop = options.orientation === 'vertical' ? 40 : 52;
  const marginBottom = options.orientation === 'vertical' ? 44 : 52;

  const timeExtent = totalYears * pixelsPerYear;
  const crossExtent = Math.max(1, laneCount) * laneSpacing;

  const width =
    options.orientation === 'vertical'
      ? Math.ceil(marginLeft + crossExtent + marginRight)
      : Math.ceil(marginLeft + timeExtent + marginRight);
  const height =
    options.orientation === 'vertical'
      ? Math.ceil(marginTop + timeExtent + marginBottom)
      : Math.ceil(marginTop + crossExtent + marginBottom);

  return {
    chartType: options.chartType,
    orientation: options.orientation,
    flipAxis: options.flipAxis,
    rootPersonId,
    individuals,
    families,
    minYear,
    maxYear,
    tickStep,
    ticks,
    laneCount,
    laneSpacing,
    pixelsPerYear,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    width,
    height,
  };
}
