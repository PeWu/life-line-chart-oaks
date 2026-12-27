# Changelog

All notable changes to this project will be documented in this file.

## [0.1.4] - 2026-12-27

- Add interface translations and plugin descriptions for 13 additional languages (Bulgarian, Czech, German, Spanish, Finnish, French, Hungarian, Italian, Dutch, Portuguese, Russian, Swedish, and Ukrainian), alongside English and Polish.
- Normalize regional locale tags using the primary language subtag, including the printable HTML language attribute, and clean up plugin README wording and formatting.

## [0.1.3] - 2026-12-23

- Switch the selected person highlight ring to a neutral border with a soft halo using the shared OAKS selection theme tokens.
- Remove the default browser focus border on mouse clicks while keeping keyboard focus outlines visible.
- Upgrade to @oaksjs/plugin 0.1.10.

## [0.1.2] - 2026-12-22

- Upgrade to @oaksjs/plugin 0.1.9 and @oaksjs/devtools 0.3.4.
- Preserve date qualifiers and placeholders, prevent spouse display from dropping descendant branches, guard exports and cancelled loads, decouple init readiness, strip interactive buttons in static SVG, and standardize Space/Enter keys.

## [0.1.1] - 2026-12-21

### Changed

- Make horizontal orientation the default layout for the Life Line Chart.

## [0.1.0] - 2026-12-21

### Added

- Initial OAKS v1 release of the Life Line Chart plugin inspired by Gramps `LifeLineChartView` and `life_line_chart`.
- Time-scaled Ancestor and Descendant chart modes with chronological year gridlines, marriage connections, and parent–child links.
- Multi-pass date estimation for missing birth, death, and marriage dates with visual distinction for estimated spans.
- Configurable generation depth, 5 color schemes (unique, surname, generation, family, sex), vertical/horizontal orientation, axis flipping, and compact lane packing.
- Full OAKS v1 support: light and dark themes, English and Polish localization, pan/zoom viewport, selection pill with re-rooting, partial-dataset notice, and SVG, PNG, PDF, and print exports.
