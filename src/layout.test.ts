import { describe, expect, it } from 'vitest';
import type { SimpleData } from '@oaksjs/plugin';
import { estimateSubgraphDates, formatLifespanLabel, parseSimpleDateToYear } from './dates.js';
import { getMessages } from './i18n.js';
import {
  buildLifeLineLayout,
  chooseTickStep,
  laneToCrossCoord,
  yearToAxisCoord,
} from './layout.js';
import { buildSettingsSchema, DEFAULT_SETTINGS, parseSettings } from './settings.js';

function createMultiGenFamily(): SimpleData {
  return {
    individuals: [
      {
        id: 'I1',
        name: { given: 'Marek', surname: 'Kowalski', full: 'Marek Kowalski' },
        sex: 'M',
        birth: { date: { year: 1995, month: 6, day: 15 } },
        famc: ['F1'],
        fams: [],
        mediaIds: [],
      },
      {
        id: 'I2',
        name: { given: 'Jan', surname: 'Kowalski', full: 'Jan Kowalski' },
        sex: 'M',
        birth: { date: { year: 1965 } },
        famc: ['F2'],
        fams: ['F1'],
        mediaIds: [],
      },
      {
        id: 'I3',
        name: { given: 'Anna', surname: 'Nowak', full: 'Anna Nowak' },
        sex: 'F',
        birth: { date: { year: 1968 } },
        famc: [],
        fams: ['F1'],
        mediaIds: [],
      },
      {
        id: 'I4',
        name: { given: 'Piotr', surname: 'Kowalski', full: 'Piotr Kowalski' },
        sex: 'M',
        birth: { date: { year: 1930 } },
        death: { date: { year: 1990 } },
        famc: ['F3'],
        fams: ['F2'],
        mediaIds: [],
      },
      {
        id: 'I5',
        name: { given: 'Maria', surname: 'Wiśniewska', full: 'Maria Wiśniewska' },
        sex: 'F',
        // Missing birth and death dates — should be estimated from F2 marriage (1958) / child Jan (1965)
        famc: [],
        fams: ['F2'],
        mediaIds: [],
      },
      {
        id: 'I6',
        name: { given: 'Stanisław', surname: 'Kowalski', full: 'Stanisław Kowalski' },
        sex: 'M',
        birth: { date: { year: 1890 } },
        // Missing death — pre-1900 maxAge = 75 -> ~1965
        famc: [],
        fams: ['F3'],
        mediaIds: [],
      },
      {
        id: 'I7',
        name: { given: 'Zofia', surname: 'Kowalska', full: 'Zofia Kowalska' },
        sex: 'F',
        birth: { date: { year: 1998 } },
        famc: ['F1'],
        fams: [],
        mediaIds: [],
      },
    ],
    families: [
      {
        id: 'F1',
        husb: 'I2',
        wife: 'I3',
        children: ['I1', 'I7'],
        marriage: { date: { year: 1992 } },
      },
      {
        id: 'F2',
        husb: 'I4',
        wife: 'I5',
        children: ['I2'],
        marriage: { date: { year: 1958 } },
      },
      {
        id: 'F3',
        husb: 'I6',
        children: ['I4'],
      },
    ],
  };
}

describe('Date parsing and estimation', () => {
  it('parses full SimpleDate, year-only, and raw strings', () => {
    expect(parseSimpleDateToYear({ year: 1995, month: 7, day: 1 })).toBeCloseTo(1995.5, 2);
    expect(parseSimpleDateToYear({ year: 1850 })).toBe(1850);
    expect(parseSimpleDateToYear({ raw: 'ABT 1823' })).toBe(1823);
    expect(parseSimpleDateToYear({ raw: 'unknown' })).toBeNull();
    expect(parseSimpleDateToYear(undefined)).toBeNull();
  });

  it('estimates missing birth, death, and marriage dates using life_line_chart rules', () => {
    const data = createMultiGenFamily();
    const individuals = new Map(data.individuals.map((p) => [p.id, p]));
    const families = new Map(data.families.map((f) => [f.id, f]));
    const generations = new Map([
      ['I1', 0],
      ['I2', 1],
      ['I3', 1],
      ['I4', 2],
      ['I5', 2],
      ['I6', 3],
      ['I7', 0],
    ]);

    const res = estimateSubgraphDates({
      individuals,
      families,
      generations,
      direction: 'ancestor',
      estimateMissing: true,
      currentYear: 2026,
    });

    // I5 (Maria) has no birth or death, married in 1958 -> birth estimated ~1933 (1958 - 25)
    const maria = res.lifespans.get('I5')!;
    expect(maria.birthEstimated).toBe(true);
    expect(maria.deathEstimated).toBe(true);
    expect(maria.startYear).toBe(1933);
    expect(maria.stillAlive).toBe(true);
    expect(maria.endYear).toBe(2026);

    // I6 (Stanisław) born 1890 (<= 1900), no death -> maxAge 75 -> 1965
    const stanislaw = res.lifespans.get('I6')!;
    expect(stanislaw.birthEstimated).toBe(false);
    expect(stanislaw.deathEstimated).toBe(true);
    expect(stanislaw.endYear).toBe(1965);
    expect(stanislaw.stillAlive).toBe(false);

    // F3 has no marriage date, child I4 born 1930 -> marriage estimated 1929
    const f3 = res.marriages.get('F3')!;
    expect(f3.estimated).toBe(true);
    expect(f3.year).toBe(1929);

    // Formatted labels reflect known vs estimated vs living
    const en = getMessages('en');
    expect(formatLifespanLabel(res.lifespans.get('I4')!, en)).toBe('1930–1990');
    expect(formatLifespanLabel(stanislaw, en)).toBe('1890–~1965');
    expect(formatLifespanLabel(res.lifespans.get('I1')!, en)).toBe('1995–');
  });

  it('produces short stubs when estimateMissingDates is disabled', () => {
    const data = createMultiGenFamily();
    const individuals = new Map(data.individuals.map((p) => [p.id, p]));
    const families = new Map(data.families.map((f) => [f.id, f]));
    const generations = new Map([['I6', 0]]);

    const res = estimateSubgraphDates({
      individuals: new Map([['I6', individuals.get('I6')!]]),
      families,
      generations,
      direction: 'ancestor',
      estimateMissing: false,
      currentYear: 2026,
    });
    const stanislaw = res.lifespans.get('I6')!;
    expect(stanislaw.startYear).toBe(1890);
    expect(stanislaw.endYear).toBe(1898);
    expect(formatLifespanLabel(stanislaw, getMessages('en'))).toBe('1890–?');
    const deathOnly = {
      ...individuals.get('I6')!,
      birth: undefined,
      death: { date: { year: 1910, qualifier: 'after' as const } },
    };
    for (const person of [deathOnly, { ...deathOnly, death: undefined }]) {
      const span = estimateSubgraphDates({
        individuals: new Map([['I6', person]]),
        families,
        generations,
        direction: 'ancestor',
        estimateMissing: false,
      }).lifespans.get('I6')!;
      expect(formatLifespanLabel(span, getMessages('pl'))).toBe(person.death ? '?–po 1910' : '?–?');
    }
  });
});

describe('Life Line Chart layout engine', () => {
  it('builds an Ancestor layout with chronological coordinates and compact lane packing', () => {
    const data = createMultiGenFamily();
    const layout = buildLifeLineLayout(data, 'I1', {
      chartType: 'ancestor',
      generations: 4,
      colorScheme: 'unique',
      orientation: 'vertical',
      flipAxis: false,
      compactLayout: true,
      estimateMissingDates: true,
      theme: 'light',
      currentYear: 2026,
    });

    expect(layout).not.toBeNull();
    // I1 + parents (I2, I3) + grandparents (I4, I5) + great-grandfather (I6) = 6 (sibling I7 excluded in ancestor mode)
    expect(layout!.individuals.map((i) => i.id).sort()).toEqual([
      'I1',
      'I2',
      'I3',
      'I4',
      'I5',
      'I6',
    ]);
    expect(layout!.families.length).toBe(3);

    // Compact packing must never overlap two lifespans in the same lane
    const byLane = new Map<number, NonNullable<typeof layout>['individuals']>();
    for (const ind of layout!.individuals) {
      const list = byLane.get(ind.lane) ?? [];
      list.push(ind);
      byLane.set(ind.lane, list);
    }
    for (const laneInds of byLane.values()) {
      laneInds.sort((a, b) => a.lifespan.startYear - b.lifespan.startYear);
      for (let i = 1; i < laneInds.length; i++) {
        expect(laneInds[i]!.lifespan.startYear).toBeGreaterThanOrEqual(
          laneInds[i - 1]!.lifespan.endYear,
        );
      }
    }

    // Earlier years have smaller Y in normal vertical mode
    expect(yearToAxisCoord(layout!, 1900)).toBeLessThan(yearToAxisCoord(layout!, 2000));
  });

  it('builds a Descendant layout including spouses and sorted children', () => {
    const data = createMultiGenFamily();
    const layout = buildLifeLineLayout(data, 'I6', {
      chartType: 'descendant',
      generations: 4,
      colorScheme: 'surname',
      orientation: 'horizontal',
      flipAxis: false,
      compactLayout: false,
      estimateMissingDates: true,
      theme: 'dark',
      currentYear: 2026,
    });

    expect(layout).not.toBeNull();
    // All 7 individuals reachable as descendants + spouses from I6
    expect(layout!.individuals).toHaveLength(7);
    expect(layout!.orientation).toBe('horizontal');
    // Without compaction, each individual gets a distinct lane
    expect(layout!.laneCount).toBe(7);

    // Surname color scheme assigns identical colors to people with the same surname
    const jan = layout!.individuals.find((i) => i.id === 'I2')!;
    const marek = layout!.individuals.find((i) => i.id === 'I1')!;
    const anna = layout!.individuals.find((i) => i.id === 'I3')!;
    expect(jan.color).toBe(marek.color);
    expect(jan.color).not.toBe(anna.color);
  });

  it('reverses the time axis when flipAxis is true', () => {
    const data = createMultiGenFamily();
    const layout = buildLifeLineLayout(data, 'I1', {
      chartType: 'ancestor',
      generations: 3,
      colorScheme: 'generation',
      orientation: 'vertical',
      flipAxis: true,
      compactLayout: true,
      estimateMissingDates: true,
      theme: 'light',
      currentYear: 2026,
    })!;

    expect(yearToAxisCoord(layout, 1900)).toBeGreaterThan(yearToAxisCoord(layout, 2000));
    expect(laneToCrossCoord(layout, 1)).toBeGreaterThan(laneToCrossCoord(layout, 0));
  });

  it('supports sex and family color schemes and returns null for unknown root', () => {
    const data = createMultiGenFamily();
    const sexLayout = buildLifeLineLayout(data, 'I1', {
      chartType: 'ancestor',
      generations: 2,
      colorScheme: 'sex',
      orientation: 'vertical',
      flipAxis: false,
      compactLayout: false,
      estimateMissingDates: true,
      theme: 'light',
      currentYear: 2026,
    })!;
    const father = sexLayout.individuals.find((i) => i.id === 'I2')!;
    const mother = sexLayout.individuals.find((i) => i.id === 'I3')!;
    expect(father.color).not.toBe(mother.color);

    const familyLayout = buildLifeLineLayout(data, 'I1', {
      chartType: 'ancestor',
      generations: 2,
      colorScheme: 'family',
      orientation: 'vertical',
      flipAxis: false,
      compactLayout: false,
      estimateMissingDates: true,
      theme: 'light',
      currentYear: 2026,
    })!;
    expect(familyLayout.individuals.find((i) => i.id === 'I2')!.branchKey).toBe('paternal');
    expect(familyLayout.individuals.find((i) => i.id === 'I3')!.branchKey).toBe('maternal');

    expect(
      buildLifeLineLayout(data, 'UNKNOWN', {
        chartType: 'ancestor',
        generations: 3,
        colorScheme: 'unique',
        orientation: 'vertical',
        flipAxis: false,
        compactLayout: true,
        estimateMissingDates: true,
        theme: 'light',
      }),
    ).toBeNull();
  });

  it('chooses sensible tick steps and validates settings parsing/schema', () => {
    expect(chooseTickStep(30)).toBe(5);
    expect(chooseTickStep(80)).toBe(10);
    expect(chooseTickStep(180)).toBe(20);
    expect(chooseTickStep(300)).toBe(25);
    expect(chooseTickStep(600)).toBe(50);
    expect(chooseTickStep(900)).toBe(100);

    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ generations: 99, chartType: 'invalid' })).toMatchObject({
      generations: 10,
      chartType: 'ancestor',
    });

    const schemaEn = buildSettingsSchema('en');
    const schemaPl = buildSettingsSchema('pl');
    expect(schemaEn.sections).toHaveLength(2);
    expect(schemaEn.sections[0]?.fields.map((f) => f.key)).toEqual([
      'chartType',
      'generations',
      'colorScheme',
      'orientation',
    ]);
    expect(schemaPl.sections[0]?.title).toBe('Wykres');
  });
});

it.each([false, true])(
  'expands a descendant even if displayed first as spouse (reverse=%s)',
  (reverse) => {
    const families = [
      { id: 'R', husb: 'root', children: reverse ? ['B', 'A'] : ['A', 'B'] },
      { id: 'AB', husb: 'A', wife: 'B', children: ['C'] },
      { id: 'BX', husb: 'B', wife: 'X', children: ['D', 'root'] },
      { id: 'XY', husb: 'X', wife: 'Y', children: ['Z'] },
    ];
    if (reverse) families.reverse();
    const individuals = ['root', 'A', 'B', 'C', 'D', 'X', 'Y', 'Z'].map((id) => ({
      ...createMultiGenFamily().individuals[0]!,
      id,
      famc: [],
      fams: families.filter((f) => f.husb === id || f.wife === id).map((f) => f.id),
    }));
    const build = (generations: number) =>
      buildLifeLineLayout({ individuals, families }, 'root', {
        ...DEFAULT_SETTINGS,
        chartType: 'descendant',
        generations,
        theme: 'light',
      })!;
    expect(
      build(3)
        .individuals.map((p) => p.id)
        .sort(),
    ).toEqual(['A', 'B', 'C', 'D', 'X', 'root']);
    expect(
      build(3)
        .families.map((f) => f.id)
        .sort(),
    ).toEqual(['AB', 'BX', 'R']);
    expect(build(2).individuals.map((p) => p.id)).not.toContain('D');
  },
);
