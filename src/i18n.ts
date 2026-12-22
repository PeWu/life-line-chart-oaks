/**
 * English and Polish UI strings for the Life Line Chart OAKS plugin.
 */

export interface LifeLineMessages {
  locale: string;
  retry: string;
  title: string;
  sectionChart: string;
  sectionDisplay: string;
  chartType: string;
  chartTypeAncestor: string;
  chartTypeDescendant: string;
  generations: string;
  colorScheme: string;
  colorUnique: string;
  colorSurname: string;
  colorGeneration: string;
  colorFamily: string;
  colorSex: string;
  orientation: string;
  orientationVertical: string;
  orientationHorizontal: string;
  flipAxis: string;
  compactLayout: string;
  showDates: string;
  showMarriageDates: string;
  estimateHelp: string;
  estimateMissingDates: string;
  unnamed: string;
  rootBadge: string;
  selectedPersonFallback: string;
  setAsRoot: string;
  generationLabel: (gen: number) => string;
  estimatedPrefix: string;
  livingSuffix: string;
  marriagePrefix: string;
  emptyNoRoot: string;
  emptyNotFound: string;
  loading: string;
  loadError: string;
  partialNotice: string;
  dismissNotice: string;
  zoomIn: string;
  zoomOut: string;
  zoomFit: string;
  printTitle: string;
}

const EN: LifeLineMessages = {
  locale: 'en',
  retry: 'Retry',
  title: 'Life Line Chart',
  sectionChart: 'Chart',
  sectionDisplay: 'Display',
  chartType: 'Chart type',
  chartTypeAncestor: 'Ancestors',
  chartTypeDescendant: 'Descendants',
  generations: 'Generations',
  colorScheme: 'Color scheme',
  colorUnique: 'Unique',
  colorSurname: 'Surname',
  colorGeneration: 'Generation',
  colorFamily: 'Family branch',
  colorSex: 'Sex',
  orientation: 'Orientation',
  orientationVertical: 'Vertical',
  orientationHorizontal: 'Horizontal',
  flipAxis: 'Reverse time axis',
  compactLayout: 'Compact layout',
  showDates: 'Show dates',
  showMarriageDates: 'Show marriages',
  estimateHelp:
    'With estimation off, ? marks unknown dates. Short bars are for selection, not recorded lifespans.',
  estimateMissingDates: 'Estimate missing dates',
  unnamed: 'N.N.',
  rootBadge: 'Root',
  selectedPersonFallback: 'Selected person',
  setAsRoot: 'Show chart for this person',
  generationLabel: (gen: number) => (gen === 0 ? 'Root' : `Gen ${gen}`),
  estimatedPrefix: '~',
  livingSuffix: 'living',
  marriagePrefix: 'm. ',
  emptyNoRoot: 'Select a person to view their life line chart.',
  emptyNotFound: 'Selected person was not found in this dataset.',
  loading: 'Loading life line chart…',
  loadError: 'Could not load genealogy data.',
  partialNotice: 'Showing a partial subset from this source; some relatives may not be loaded.',
  dismissNotice: 'Dismiss notice',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomFit: 'Fit',
  printTitle: 'Life Line Chart',
};

const PL: LifeLineMessages = {
  locale: 'pl',
  retry: 'Spróbuj ponownie',
  title: 'Wykres linii życia',
  sectionChart: 'Wykres',
  sectionDisplay: 'Wyświetlanie',
  chartType: 'Typ wykresu',
  chartTypeAncestor: 'Przodkowie',
  chartTypeDescendant: 'Potomkowie',
  generations: 'Pokolenia',
  colorScheme: 'Kolory',
  colorUnique: 'Unikalne',
  colorSurname: 'Nazwisko',
  colorGeneration: 'Pokolenie',
  colorFamily: 'Gałąź rodziny',
  colorSex: 'Płeć',
  orientation: 'Orientacja',
  orientationVertical: 'Pionowa',
  orientationHorizontal: 'Pozioma',
  flipAxis: 'Odwróć oś czasu',
  compactLayout: 'Kompaktowy układ',
  showDates: 'Pokaż daty',
  showMarriageDates: 'Pokaż małżeństwa',
  estimateHelp:
    'Po wyłączeniu szacowania znak ? oznacza nieznaną datę. Krótkie paski służą do zaznaczania, nie wskazują długości życia.',
  estimateMissingDates: 'Szacuj brakujące daty',
  unnamed: 'N.N.',
  rootBadge: 'Główna',
  selectedPersonFallback: 'Wybrana osoba',
  setAsRoot: 'Ustaw jako osobę główną',
  generationLabel: (gen: number) => (gen === 0 ? 'Główna' : `Pok. ${gen}`),
  estimatedPrefix: '~',
  livingSuffix: 'żyje',
  marriagePrefix: 'śl. ',
  emptyNoRoot: 'Wybierz osobę, aby wyświetlić wykres linii życia.',
  emptyNotFound: 'Nie znaleziono wybranej osoby w tym zbiorze danych.',
  loading: 'Ładowanie wykresu linii życia…',
  loadError: 'Nie udało się załadować danych genealogicznych.',
  partialNotice: 'Wyświetlany jest częściowy podzbiór danych; część krewnych może być niedostępna.',
  dismissNotice: 'Zamknij powiadomienie',
  zoomIn: 'Powiększ',
  zoomOut: 'Pomniejsz',
  zoomFit: 'Dopasuj',
  printTitle: 'Wykres linii życia',
};

export function getMessages(locale?: string): LifeLineMessages {
  if (locale && locale.toLowerCase().startsWith('pl')) {
    return PL;
  }
  return EN;
}
