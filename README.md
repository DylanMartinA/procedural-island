# Procedural Island

A prototype for generating 3D floating islands from a numeric seed. It's a feasibility study
for Elaris, a recycling app where every user gets their own small island that becomes more
lush as they recycle. Rather than modeling an island per account, the idea is to generate one:
a seed goes in, and out comes a complete low-poly landmass, including its underside, that has
its own shape and terrain but shares a consistent art style with every other island. The same
seed and generator version should always rebuild the same island, so an app only needs to
store the seed. This repo is standalone and doesn't depend on anything else in Elaris. It's
here to answer whether the approach looks good, stays fast enough for mobile, and leaves room
to place trees and other details on the terrain later.

## Layout

- `src/generator/` is the island generator. Plain TypeScript with no dependencies and no DOM
  or Three.js access, so it can be ported to Dart later. All randomness comes from a seeded rng.
- `src/viewer/` is the Three.js viewer for looking at generated islands.

## Setup

Requires Node 22.12 or newer.

```sh
npm install
```

## Running

```sh
npm run dev
```

Then open the local URL Vite prints (http://localhost:5173 by default). Drag to orbit, scroll
to zoom, right-drag to pan.

`npm run build` makes a production build in `dist/`, and `npm run preview` serves it.

## Testing

```sh
npm test
npx tsc --noEmit
```

`npm test` runs the Vitest suite once. Tests live in `__tests__` folders next to the code they
cover. `npm run format` runs Prettier over the source.
