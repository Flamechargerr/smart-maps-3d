# Smart Maps 3D

> A Mumbai-centered map with place search, directions, saved places, and an optional 3D visualization demo.

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black)
![MapLibre](https://img.shields.io/badge/MapLibre_GL-396CB2?style=flat-square&logo=maplibre&logoColor=white)
![deck.gl](https://img.shields.io/badge/deck.gl-FF6600?style=flat-square&logo=uber&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)

## Features

### 🌍 3D Map Engine
- **OpenFreeMap Liberty** — free, realistic 3D buildings, no API key required
- Opens directly on Mumbai with a pitched city view
- **Satellite/Default** layer switching

### Optional 3D demo (deck.gl)

The demo uses generated points and predefined trips and connections. It has no live traffic or population feed.
- **HexagonLayer** — 3D hexagonal heatmap columns showing activity density
- **ArcLayer** — curved light arcs connecting Mumbai's major landmarks
- **TripsLayer** — animated vehicle trails flowing through city routes
- **ScatterplotLayer** — scattered data particles with color/size encoding

### 🔍 Smart Search
- Real-time geocoding via **Nominatim** (OpenStreetMap)
- Submit a place name to search with contextual emoji icons (🍽️ 🏨 🚉 🏛️)
- Reverse geocoding on map click

### 🧭 Real Directions
- Turn-by-turn routing via **OSRM** (Open Source Routing Machine)
- Drive / Bike / Walk profiles
- Route lines persist when switching map styles
- Select a maneuver to inspect its numbered location and heading in 3D. Overview fits the route in the map area beside or above the directions panel.
- Switch travel modes to recalculate with the same endpoints.

### Interface
- Glassmorphic panels with `backdrop-filter` blur
- Framer Motion spring physics on every interaction
- System typography with tight tracking
- Bottom navigation bar (Explore / Go / 3D demo / Saved)
- Explore chips (Restaurants, Hotels, Petrol, ATMs, Shopping, Attractions)
- Place cards with addresses, coordinates, and locally saved favorites
- Custom marker drop animation with pulse rings
- Atmospheric vignette overlay
- Cinematic loading screen with globe spinner

## Tech Stack

| Component | Technology | Cost |
|-----------|-----------|------|
| Map Engine | MapLibre GL JS | Free |
| Map Tiles | OpenFreeMap Liberty | Free, no key |
| 3D Viz | deck.gl (WebGL) | Free |
| Search | Nominatim | Free, no key |
| Routing | OSRM | Free, no key |
| UI | React + Framer Motion | Free |
| Build | Vite + TypeScript | Free |

**Total cost: $0**

## Quick Start

```bash
git clone https://github.com/Flamechargerr/smart-maps-3d.git
cd smart-maps-3d
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173)

## Architecture

```
src/
├── App.tsx                       # Main app shell, routing, state management
├── main.tsx                      # Entry point
├── components/
│   ├── map/
│   │   ├── MapComponent.tsx      # MapLibre GL JS with a pitched city view
│   │   ├── DeckOverlay.tsx       # deck.gl GPU 3D visualization layers
│   │   └── LayerSelector.tsx     # Map style switcher
│   └── panels/
│       ├── SearchPanel.tsx       # Nominatim geocoding with explicit search
│       ├── DirectionsPanel.tsx   # OSRM routing with turn-by-turn
│       └── PlaceCard.tsx         # Place details bottom sheet
└── styles/
    ├── index.css                 # 700+ lines of premium CSS
    └── App.css
```

## Visual Showcase

### Project Banner

![Smart Maps 3D banner](./docs/images/smart-maps-banner.svg)

### Architecture Snapshot

![Smart Maps 3D architecture](./docs/images/smart-maps-architecture.svg)

### Runtime Screenshots

#### Main Explore UI

![Smart Maps 3D main explore UI](./docs/images/app-home.png)

#### Directions Panel

![Live Mumbai walking route with the third maneuver selected in 3D](./docs/images/route-preview-mobile.png)

Map data © OpenStreetMap contributors, rendered with OpenFreeMap.

#### Layer Selector

![Smart Maps 3D layer selector](./docs/images/app-layers.png)

## License

MIT
