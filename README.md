# Strada Horizon: Apex Edition

A 3D browser driving simulator built with React, TypeScript, Three.js and Vite. It features three mountain passes, six sculpted sports cars, dynamic weather, a tuning garage and procedural Web Audio.

Originally generated in [Google AI Studio](https://ai.studio/apps/e04f8356-181d-4aaf-b098-723ab756bb93).

## Prerequisites

- **Node.js** `^20.19.0` or `>=22.12.0` (required by Vite 8)
- **npm** (bundled with Node.js) — or [Bun](https://bun.sh) if you prefer the bundled `bun.lock`

## Run Locally

```bash
npm install
npm run dev
```

Open **http://localhost:3000** in your browser. The dev server listens on all interfaces (`0.0.0.0`), so it is also reachable from other devices on your local network.

No API keys or `.env.local` file are needed to run the app.

> If port 3000 is already in use, run `npx vite --port 3001`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server with HMR on port 3000 |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Type-check the project with `tsc --noEmit` |
| `npm test` | Run the physics unit tests (`src/engine/slice.test.ts`) |
| `npm run clean` | Remove build output (`dist/`, `server.js`) |

## Tech Stack

- **React 19** + **TypeScript 7**
- **Vite 8** with `@vitejs/plugin-react`
- **Three.js** for 3D rendering
- **Tailwind CSS 4** via `@tailwindcss/vite`
- **Capacitor** configuration for packaging as an Android app (see [`PLAY_STORE_CHECKLIST.md`](PLAY_STORE_CHECKLIST.md))

## Dependency Notes

`esbuild` is pinned to `^0.28.0` in `devDependencies`: Vite 8 accepts `esbuild@^0.27.0 || ^0.28.0`, and the installed `tsx` requires `esbuild@~0.28.0`. Both `package-lock.json` and `bun.lock` are kept in sync with this constraint.

## Android / Google Play

`capacitor.config.ts` and `PLAY_STORE_CHECKLIST.md` describe how to package the production build as an Android App Bundle. Those steps require the Android SDK and are separate from local web development.

## License

See the repository for license information.
