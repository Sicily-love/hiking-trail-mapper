<div align="center">

# Outdoor Route Studio

**A tool for viewing hiking tracks, measuring routes, and planning itineraries**

[中文](README.md) · [Open online](https://sicily-love.github.io/hiking-trail-mapper/) · [Features](docs/FEATURES.en.md)

![version](https://img.shields.io/badge/version-v3.2.0-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)
![license](https://img.shields.io/badge/license-MIT-green)

</div>

Outdoor Route Studio displays and compares hiking tracks, measures partial routes, plans daily itineraries, and manages waypoints, escape routes, and stitched tracks. Use it through GitHub Pages or as a standalone HTML file.

## Get started

### Online

Open [GitHub Pages](https://sicily-love.github.io/hiking-trail-mapper/). Android and desktop Chrome can install it as a PWA. The installed application shell starts offline, but the satellite basemap still requires a network connection.

### Standalone HTML

Download and open [`hiking-trail-mapper.html`](hiking-trail-mapper.html). Its code, styles, and runtime libraries are inlined, so Node.js and a local server are not required.

### Import data

Select **Add trail**, then choose or drop files in the import area:

| File | Use |
|---|---|
| `.kml` | Import one or more tracks |
| `.zip` / `.kml.zip` | Read KML files contained in an archive |
| `.ors-project.json` | Use **Restore complete project** to restore tracks, itineraries, waypoints, and workspace settings |

GPX and GeoJSON are not parsed directly. Convert them to KML first.

## Features

| Feature | Description |
|---|---|
| Tracks and groups | Set a primary track, organize groups, and control track overlays |
| Measure | Select and drag A/B points to inspect route distance, gain, loss, and elevation |
| Itinerary | Adjust daily boundaries and calculate distance, elevation change, elevation range, and camp data |
| Waypoints | Record a type, name, description, and optional image |
| Camp weather | View seven-day daily, hourly, or three-hour forecasts focused on rain, snow, and wind, with Windy and meteoblue coordinate links |
| Escape routes | Select part of the primary or another grouped track and assign it to one or more itinerary days |
| Track stitching | Trim, reverse, order, and join track parts without counting gaps as distance or elevation change |
| Undo and redo | Revert or restore track, segment, waypoint, escape-route, and stitching edits |
| Export | Export KML, group ZIP, itinerary Markdown, or a complete project backup |

See [Features](docs/FEATURES.en.md) for detailed workflows.

## Offline use and data

- Tracks, itineraries, and workspace settings are stored in the current browser's IndexedDB.
- The PWA and standalone HTML can run the application and route tools offline; the satellite basemap is unavailable without a network connection.
- Camp forecasts require a connection. Results are requested on demand and cached in memory for 30 minutes; Windy and meteoblue links open the camp coordinates in their weather maps.
- Hourly forecasts use the camp's local time. Three-hour periods sum rain and snowfall and show the highest hourly wind, gust, and precipitation-probability values.
- A camp's latitude, longitude, and elevation are sent to Open-Meteo only when its forecast is opened.
- The application has no project server for uploading tracks. Satellite tiles are still requested from the map provider.
- Export an `.ors-project.json` backup before clearing browser data, changing browsers, or moving to another device.
- KML and ZIP are suitable for exchanging routes with other map software, but they do not contain the complete workspace state.

## Local development

The project uses Node.js 24, TypeScript, and Vite.

```bash
git clone https://github.com/Sicily-love/hiking-trail-mapper.git
cd hiking-trail-mapper
npm ci
npm run dev
```

Common commands:

| Command | Purpose |
|---|---|
| `npm test` | Run lightweight tests selected for the current changes |
| `npm run typecheck` | Check TypeScript and Svelte |
| `npm run test:unit` | Run Node unit tests |
| `npm run build` | Generate `dist/`, the root standalone HTML, and release metadata |
| `npm run build:web` | Generate the hosted PWA with hashed assets in `dist-web/` |
| `npm run build:preview` | Build the standalone MapLibre/Leaflet preview |
| `npm run api:dev` | Start the optional local Fastify geographic API |
| `npm run test:full` | Run the complete release test suite |
| `npm run release:prepare` | Synchronize release files, run the full suite, and rebuild `dist/` |

The full suite covers real-Chrome behavior, large-project performance, PWA offline startup, end-to-end workflows, and responsive visual regression. See [Testing](docs/TESTING.en.md) for requirements.

## Code structure

`src/` contains the application source. Root `index.html` only loads the Vite entry point. `hiking-trail-mapper.html`, `dist/`, and `dist-web/` are generated. GitHub Pages deploys the hosted PWA from `dist-web/`.

```text
src/
├── app/        Bootstrap, state, commands, and render scheduling
├── core/       DOM-free calculations and data models
├── features/   Measure, segment, waypoint, itinerary, and escape features
├── adapters/   Leaflet, IndexedDB, file, weather, and browser interfaces
├── ui/         Svelte components, sidebar, panels, and dialogs
└── styles/     Component, layout, and theme styles
```

See [Architecture](docs/ARCHITECTURE.en.md) for module ownership and the boot sequence.

## Documentation

- [Features](docs/FEATURES.en.md)
- [Architecture](docs/ARCHITECTURE.en.md)
- [Testing](docs/TESTING.en.md)
- [Contributing](docs/CONTRIBUTING.en.md)
- [Sample tracks](examples/README.en.md)

## Version

- Current version: v3.2.0
- Release history: [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
