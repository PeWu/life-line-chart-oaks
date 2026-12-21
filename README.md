# life-line-chart-oaks

Standalone offline [OAKS v1](https://github.com/PeWu/oaks) genealogy visualization plugin porting the concepts of Gramps **LifeLineChartView** (`life_line_chart`) to the browser.

## Development

```bash
npm install
npm run dev          # Interactive OAKS Dev Shell
npm run typecheck    # Strict TypeScript check
npm run test         # Unit & OAKS protocol tests (Vitest)
npm run build        # Bundle dist/plugin.js + dist/manifest.json via oaks pack
npm run validate     # Validate dist/manifest.json & bundle SHA-256
npm run format:check # Prettier formatting check
```

## License

MIT
