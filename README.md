# Smart Maps 3D

Explore Mumbai at street level, compare walking, cycling, and driving routes, and inspect individual turns in 3D. Search covers places across India.

![Desktop route overview showing the walking route from Chhatrapati Shivaji Maharaj Terminus to the Gateway of India on a Mumbai street map](docs/images/mumbai-route-overview.webp)

*Chhatrapati Shivaji Maharaj Terminus → Gateway of India. The route panel shows the walking estimate and maneuver list alongside the map.*

## Preview a turn

1. Search for **Gateway of India**, submit the search, and select the landmark.
2. Choose **Directions** on the place card. Search for **Chhatrapati Shivaji Maharaj Terminus** as the starting point and select a result.
3. Get directions, then switch between **Drive**, **Bike**, and **Walk** to recalculate the journey.
4. Select a maneuver to see its numbered pin and travel heading in 3D. Choose **Overview** to fit the full route back into view.

<img src="docs/images/route-preview-mobile.png" width="300" alt="Mobile walking route with turn 3 selected. A numbered pin marks the right turn onto Saint George Road above the directions panel.">

*On a phone, the maneuver list sits below the map so the selected intersection stays visible.*

## Explore and save a place

![Gateway of India selected on the desktop map, with its address, coordinates, and Directions, Save, and Share actions](docs/images/mumbai-place-card.webp)

Select a search result, choose a nearby category such as **Restaurants**, or click the map to drop a pin. **Save** keeps a place in this browser across reloads. **Share** opens the device’s share menu or copies a map link when clipboard access is available.

Use **Map layers** to switch between **Default**, **Satellite**, and **Hybrid**. The separate **3D demo** shows generated density points, predefined connections, and simulated trips around Mumbai.

## Run locally

Use Node.js 22.12 or later, npm, and a browser with WebGL support. The default map, search, and routing services require internet access and work without an API key.

```bash
git clone https://github.com/Flamechargerr/smart-maps-3d.git
cd smart-maps-3d
npm ci
npm run dev
```

Open the local URL printed by Vite. Run `npm run lint` to check the source, `npm run build` to create a production build, and `npm run preview` to serve that build locally.

## Map data and services

| Feature | Implementation |
| --- | --- |
| Streets and 3D buildings | MapLibre GL JS with the OpenFreeMap Liberty style and © OpenStreetMap contributors |
| Satellite and hybrid views | Esri World Imagery, with reference layers in Hybrid |
| Place search and dropped-pin addresses | Nominatim geocoding |
| Route geometry, times, and maneuvers | OSRM driving, cycling, and walking services |
| Optional 3D demo | deck.gl layers loaded when the demo opens |
| Interface and build | React, TypeScript, Framer Motion, and Vite |

Screenshot map credits: [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [OpenFreeMap](https://openfreemap.org/).

## License

MIT
