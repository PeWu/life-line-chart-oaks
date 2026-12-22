/**
 * Chronological date parsing and multi-pass date estimation inspired by
 * `life_line_chart/BaseIndividual.py` and Gramps `LifeLineChartView`.
 */

import type { SimpleDate, SimpleFamily, SimpleIndividual } from '@oaksjs/plugin';
import { formatYear } from '@oaksjs/plugin/helpers';
import type { LifeLineMessages } from './i18n.js';

/** The timeline always has coordinates, even when the source has no date. */
type Endpoint = { kind: 'recorded'; date: SimpleDate } | { kind: 'inferred' | 'placeholder' };
function endpoint(date: SimpleDate | undefined, estimate: boolean): Endpoint {
  if (date && (date.year !== undefined || date.raw?.trim())) return { kind: 'recorded', date };
  return { kind: estimate ? 'inferred' : 'placeholder' };
}
export function uncertain(date?: SimpleDate): boolean {
  return date?.year === undefined || !!date.end || (!!date.qualifier && date.qualifier !== 'exact');
}
export interface EstimatedLifespan {
  birth: Endpoint;
  death: Endpoint;
  startYear: number;
  endYear: number;
  birthYearKnown: number | null;
  deathYearKnown: number | null;
  birthEstimated: boolean;
  deathEstimated: boolean;
  stillAlive: boolean;
}

export interface EstimatedMarriage {
  year: number;
  estimated: boolean;
}

export interface DateEstimationResult {
  lifespans: Map<string, EstimatedLifespan>;
  marriages: Map<string, EstimatedMarriage>;
}

const DEFAULT_GENERATION_SPAN = 28;
const DEFAULT_MARRIAGE_AGE = 25;
const FALLBACK_ANCHOR_YEAR = 1950;
const UNESTIMATED_STUB_YEARS = 8;

/** Extracts a fractional calendar year from a `SimpleDate`, or `null` if unavailable. */
export function parseSimpleDateToYear(date?: SimpleDate): number | null {
  if (!date) return null;
  if (typeof date.year === 'number' && Number.isFinite(date.year)) {
    const month =
      typeof date.month === 'number' && date.month >= 1 && date.month <= 12 ? date.month : 1;
    const day = typeof date.day === 'number' && date.day >= 1 && date.day <= 31 ? date.day : 1;
    return date.year + (month - 1) / 12 + (day - 1) / 365.25;
  }
  if (date.raw) {
    const match = date.raw.match(/\b(\d{4})\b/);
    if (match) {
      return Number(match[1]);
    }
  }
  return null;
}

/** Returns the maximum expected lifespan age used by `life_line_chart` (75 <= 1900, 100 > 1900). */
export function maxExpectedAge(referenceYear: number): number {
  return referenceYear > 1900 ? 100 : 75;
}

/**
 * Estimates missing birth, death, and marriage dates across a subgraph using iterative
 * family-context propagation (mirroring `life_line_chart`'s estimation rules):
 * - Marriage: 1 year before earliest child's birth, or 25 years after earliest parent's birth.
 * - Birth: 1 year after parents' marriage (+ sibling spacing), or 25 years after parents' birth,
 *   or 25 years before own marriage, or 25 years before earliest child's birth,
 *   or `deathYear - maxAge`, or relative to generation anchor.
 * - Death: `birthYear + maxAge` (75 for birth <= 1900, 100 for birth > 1900), clamped to `currentYear`
 *   and at least as late as the person's latest marriage or child's birth.
 */
export function estimateSubgraphDates(params: {
  individuals: Map<string, SimpleIndividual>;
  families: Map<string, SimpleFamily>;
  generations: Map<string, number>;
  direction: 'ancestor' | 'descendant';
  estimateMissing: boolean;
  currentYear?: number;
}): DateEstimationResult {
  const { individuals, families, generations, direction, estimateMissing } = params;
  const currentYear = params.currentYear ?? new Date().getFullYear();

  const knownBirth = new Map<string, number>();
  const knownDeath = new Map<string, number>();
  const knownMarriage = new Map<string, number>();

  for (const [id, ind] of individuals) {
    const b = parseSimpleDateToYear(ind.birth?.date);
    const d = parseSimpleDateToYear(ind.death?.date);
    if (b !== null) knownBirth.set(id, b);
    if (d !== null) knownDeath.set(id, d);
  }
  for (const [fid, fam] of families) {
    const m = parseSimpleDateToYear(fam.marriage?.date);
    if (m !== null) knownMarriage.set(fid, m);
  }

  const estBirth = new Map<string, number>(knownBirth);
  const estDeath = new Map<string, number>(knownDeath);
  const estMarriage = new Map<string, number>(knownMarriage);

  if (estimateMissing) {
    // Iterative propagation (up to 6 passes) resolves multi-generation gaps cleanly.
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;

      // 1. Estimate missing marriage dates from children or spouses
      for (const [fid, fam] of families) {
        if (estMarriage.has(fid)) continue;
        const childBirths = fam.children
          .map((cid) => estBirth.get(cid))
          .filter((y): y is number => y !== undefined);
        if (childBirths.length > 0) {
          estMarriage.set(fid, Math.min(...childBirths) - 1);
          changed = true;
          continue;
        }
        const spouseBirths = [fam.husb, fam.wife]
          .map((pid) => (pid ? estBirth.get(pid) : undefined))
          .filter((y): y is number => y !== undefined);
        if (spouseBirths.length > 0) {
          estMarriage.set(fid, Math.max(...spouseBirths) + DEFAULT_MARRIAGE_AGE);
          changed = true;
        }
      }

      // 2. Estimate missing birth dates from parents, own marriages, children, or death
      for (const [id, ind] of individuals) {
        if (estBirth.has(id)) continue;

        // 2a. Parents' marriage (+ sibling offset if multiple children)
        let candidate: number | null = null;
        for (const fid of ind.famc) {
          const fam = families.get(fid);
          if (!fam) continue;
          const mYear = estMarriage.get(fid);
          if (mYear !== undefined) {
            const sibIndex = Math.max(0, fam.children.indexOf(id));
            candidate = mYear + 1 + sibIndex * 2;
            break;
          }
          const parentBirths = [fam.husb, fam.wife]
            .map((pid) => (pid ? estBirth.get(pid) : undefined))
            .filter((y): y is number => y !== undefined);
          if (parentBirths.length > 0) {
            const sibIndex = Math.max(0, fam.children.indexOf(id));
            candidate = Math.max(...parentBirths) + DEFAULT_GENERATION_SPAN + sibIndex * 2;
            break;
          }
        }

        // 2b. Own earliest marriage
        if (candidate === null) {
          const ownMarriages = ind.fams
            .map((fid) => estMarriage.get(fid))
            .filter((y): y is number => y !== undefined);
          if (ownMarriages.length > 0) {
            candidate = Math.min(...ownMarriages) - DEFAULT_MARRIAGE_AGE;
          }
        }

        // 2c. Earliest child's birth
        if (candidate === null) {
          const childBirths: number[] = [];
          for (const fid of ind.fams) {
            const fam = families.get(fid);
            if (!fam) continue;
            for (const cid of fam.children) {
              const cb = estBirth.get(cid);
              if (cb !== undefined) childBirths.push(cb);
            }
          }
          if (childBirths.length > 0) {
            candidate = Math.min(...childBirths) - DEFAULT_GENERATION_SPAN;
          }
        }

        // 2d. Own death date minus max expected age
        if (candidate === null) {
          const d = estDeath.get(id);
          if (d !== undefined) {
            candidate = d - maxExpectedAge(d);
          }
        }

        if (candidate !== null) {
          estBirth.set(id, Math.min(candidate, currentYear));
          changed = true;
        }
      }

      if (!changed) break;
    }
  }

  // Compute a sensible anchor year for any remaining completely undated people
  let anchorYear = FALLBACK_ANCHOR_YEAR;
  const rootAnchorCandidates: number[] = [];
  for (const [id, b] of estBirth) {
    const gen = generations.get(id) ?? 0;
    const sign = direction === 'ancestor' ? 1 : -1;
    rootAnchorCandidates.push(b + sign * gen * DEFAULT_GENERATION_SPAN);
  }
  if (rootAnchorCandidates.length > 0) {
    rootAnchorCandidates.sort((a, b) => a - b);
    anchorYear = rootAnchorCandidates[Math.floor(rootAnchorCandidates.length / 2)]!;
  }

  const lifespans = new Map<string, EstimatedLifespan>();

  for (const [id, ind] of individuals) {
    const birthKnown = knownBirth.get(id) ?? null;
    const deathKnown = knownDeath.get(id) ?? null;
    const gen = generations.get(id) ?? 0;
    const sign = direction === 'ancestor' ? -1 : 1;

    let startYear: number;
    const birthEstimated = uncertain(ind.birth?.date);

    if (birthKnown !== null) {
      startYear = birthKnown;
    } else if (estimateMissing && estBirth.has(id)) {
      startYear = estBirth.get(id)!;
    } else if (!estimateMissing && deathKnown !== null) {
      startYear = deathKnown - UNESTIMATED_STUB_YEARS;
    } else {
      startYear = Math.min(currentYear - 1, anchorYear + sign * gen * DEFAULT_GENERATION_SPAN);
    }

    let endYear: number;
    const deathEstimated = uncertain(ind.death?.date);
    let stillAlive = false;

    if (deathKnown !== null) {
      endYear = Math.max(startYear + 0.5, deathKnown);
    } else if (estimateMissing) {
      const maxAge = maxExpectedAge(startYear);
      let estimatedEnd = startYear + maxAge;

      // Ensure lifespan covers own marriages and children's births
      for (const fid of ind.fams) {
        const m = estMarriage.get(fid);
        if (m !== undefined && m + 1 > estimatedEnd) {
          estimatedEnd = m + 1;
        }
        const fam = families.get(fid);
        if (fam) {
          for (const cid of fam.children) {
            const cb = estBirth.get(cid);
            if (cb !== undefined && cb + 1 > estimatedEnd) {
              estimatedEnd = cb + 1;
            }
          }
        }
      }

      if (estimatedEnd >= currentYear) {
        endYear = Math.max(startYear + 0.5, currentYear);
        stillAlive = true;
      } else {
        endYear = Math.max(startYear + 0.5, estimatedEnd);
      }
    } else {
      // Unestimated mode: show a short stub so the person is still selectable on the timeline
      endYear = Math.min(currentYear, startYear + UNESTIMATED_STUB_YEARS);
      if (endYear <= startYear) {
        endYear = startYear + 1;
      }
    }

    if (birthKnown === null && !estBirth.has(id)) {
      estBirth.set(id, startYear);
    }

    lifespans.set(id, {
      birth: endpoint(ind.birth?.date, estimateMissing),
      death: endpoint(ind.death?.date, estimateMissing),
      startYear,
      endYear,
      birthYearKnown: birthKnown,
      deathYearKnown: deathKnown,
      birthEstimated,
      deathEstimated,
      stillAlive,
    });
  }

  // Final pass on marriage dates so every family has a valid chronological marriage coordinate
  const marriages = new Map<string, EstimatedMarriage>();
  for (const [fid, fam] of families) {
    const known = knownMarriage.get(fid);
    if (known !== undefined) {
      marriages.set(fid, { year: known, estimated: false });
      continue;
    }
    const existing = estMarriage.get(fid);
    if (existing !== undefined) {
      marriages.set(fid, { year: existing, estimated: true });
      continue;
    }
    const childStarts = fam.children
      .map((cid) => lifespans.get(cid)?.startYear)
      .filter((y): y is number => y !== undefined);
    if (childStarts.length > 0) {
      marriages.set(fid, { year: Math.min(...childStarts) - 1, estimated: true });
      continue;
    }
    const spouseStarts = [fam.husb, fam.wife]
      .map((pid) => (pid ? lifespans.get(pid)?.startYear : undefined))
      .filter((y): y is number => y !== undefined);
    const fallback =
      spouseStarts.length > 0
        ? Math.max(...spouseStarts) + DEFAULT_MARRIAGE_AGE
        : FALLBACK_ANCHOR_YEAR;
    marriages.set(fid, { year: Math.min(currentYear, fallback), estimated: true });
  }

  return { lifespans, marriages };
}

/** Formats a compact lifespan string like `1880–1952`, `~1880–1952`, or `1990–`. */
export function formatLifespanLabel(span: EstimatedLifespan, messages: LifeLineMessages): string {
  function label(source: Endpoint, coordinate: number) {
    if (source.kind === 'recorded') return formatYear(source.date, { locale: messages.locale });
    if (source.kind === 'placeholder') return '?';
    return `${messages.estimatedPrefix}${Math.floor(coordinate)}`;
  }
  const death =
    span.stillAlive && span.death.kind === 'inferred' ? '' : label(span.death, span.endYear);
  return `${label(span.birth, span.startYear)}–${death}`;
}
