# Lateral Calcs — Traditional Wood-Frame Lateral Design

React + TypeScript + Vite web app translated from `CALCS - Lateral_Traditional CALCS.xltm`, matching the architecture and Cloudflare Worker authentication pattern of `header-schedule-selector`.

## Features

- **1. Project Setup** — Project info, wind parameters (ASCE 7), seismic inputs, framing species / specific gravity (`G`), and ASD reduction factors.
- **2. Wind & Seismic** — ASCE 7 MWFRS wind pressure calculation (with `0.6W` ASD factor, minimum `16 psf` walls / `8 psf` roof, and Fig. 28.6-1 $p_{s30}$ table) plus dynamic 1-, 2-, and 3-story seismic dead-load and story shear tables.
- **3. Shear Walls & HDU** — Multiple grid lines supporting **Perforated (`PERF`)** and **Segmented (`SEG`)** shear walls per SDPWS 4.3, integrated overturning & Simpson **HDU2–HDU14 / MST37–MST72** selection, and APA Portal Frame (**LRP**) bilinear interpolation.
- **4. Shear Capacities** — Live 2021 SDPWS Table 4.3A blocked (`SW1`–`SW7`) and unblocked (`SW0`) capacities with Table 4.3.3.2 spacing controls, plus Simpson hold-down & strap tie tables.
- **Export Preview** — Multi-page PDF report (`jsPDF` + `jspdf-autotable`), CSV summary export, print view, and `.json` project save/open with `localStorage` persistence.

## Local Development

```bash
npm install
npm test
npm run dev
npm run build
```

## Cloudflare Workers Auth Setup

This Worker uses the same secret-based login pattern as `header-schedule-selector` (`AUTH_USER`, `AUTH_PASS`, `SESSION_SECRET`). Set those secrets once on the Worker:

```bash
npx wrangler secret put AUTH_USER
npx wrangler secret put AUTH_PASS
npx wrangler secret put SESSION_SECRET
npm run build && npx wrangler deploy
```
