import { calcGridLine, calcSeismicLoads, calcShearCapacities, calcWindPressure, computeAxisTributaries } from './calculations';
import { createId } from './storage';
import type {
  DeadLoadRow,
  GridAxisDef,
  GridLineItem,
  LateralProjectState,
  SegWallRow,
  ShearWallCode,
  StoryCount,
  StoryLevel,
} from './types';

export type DxfUnit = 'in' | 'ft' | 'mm' | 'm';

export interface DxfLine {
  layer: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DxfText {
  layer: string;
  text: string;
  x: number;
  y: number;
}

export interface ParsedDxf {
  fileName: string;
  layers: string[];
  detectedUnit: DxfUnit | null;
  lines: DxfLine[];
  texts: DxfText[];
}

export interface AnalyzedWallSegment {
  startFt: number;
  endFt: number;
  lengthFt: number;
  offsetFromGridFt: number;
  isInterior: boolean;
}

export interface AnalyzedGridLine {
  axis: 'H' | 'V';
  label: string;
  positionFt: number;
  rawPos: number;
  spacingToNextFt: number;
  tributaryWidthFt: number;
  wallsFt: AnalyzedWallSegment[];
  totalWallLengthFt: number;
}

import { ALL_SNOW_OPTIONS, DEFAULT_OPENING_HEIGHT_IN, SPAN_OPTIONS } from './header/constants';
import type { ScheduleItem, WindExposure } from './header/types';

export interface DetectedOpening {
  gridLabel: string;
  axis: 'H' | 'V';
  startFt: number;
  endFt: number;
  widthFt: number;
  scheduleSpanFt: number;
  isInterior: boolean;
  planXFt?: number;
  planYFt?: number;
}

export interface AnalyzedDxfPlan {
  unit: DxfUnit;
  scaleToFt: number;
  boundsFt: { minX: number; minY: number; maxX: number; maxY: number };
  totalWidthFt: number; // X span (vertical grids)
  totalHeightFt: number; // Y span (horizontal grids)
  horizontalGrids: AnalyzedGridLine[];
  verticalGrids: AnalyzedGridLine[];
  matchedWalls: Array<{
    x1Ft: number;
    y1Ft: number;
    x2Ft: number;
    y2Ft: number;
    gridLabel: string;
    axis: 'H' | 'V';
    offsetFromGridFt: number;
    isInterior: boolean;
    isOffset: boolean;
  }>;
  unmatchedWalls: Array<{ x1Ft: number; y1Ft: number; x2Ft: number; y2Ft: number; isInterior: boolean }>;
  offsetWallCount: number;
  interiorWallCount: number;
  exteriorWallLf: number; // Total LF of all walls on primary/bearing layer (matched + unmatched)
  interiorWallLf: number; // Total LF of all walls on interior/nonbearing layer (matched + unmatched)
  detectedOpenings: DetectedOpening[];
  warnings: string[];
}

const UNIT_TO_FT: Record<DxfUnit, number> = {
  ft: 1,
  in: 1 / 12,
  mm: 1 / 304.8,
  m: 3.280839895,
};

function cleanMtext(raw: string): string {
  return raw
    .replace(/\\P/gi, ' ')
    .replace(/\\~+/g, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/%%[CcDdPp]/g, '')
    .trim();
}

function normalizeGridLabel(raw: string): string {
  const cleaned = cleanMtext(raw).replace(/\s+/g, ' ').trim();
  const m = cleaned.match(/^GRID\s+([A-Z0-9.\-']+)$/i);
  return (m ? m[1] : cleaned).toUpperCase().slice(0, 12);
}

/**
 * Pure client-side ASCII DXF parser supporting:
 * - HEADER $INSUNITS
 * - ENTITIES: LINE, LWPOLYLINE, POLYLINE/VERTEX, TEXT, MTEXT
 */
export function parseDxfString(content: string, fileName = 'plan.dxf'): ParsedDxf {
  const rawLines = content.split(/\r?\n/);
  const pairs: Array<{ code: number; val: string }> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number(rawLines[i].trim());
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, val: rawLines[i + 1].trim() });
  }

  let section = '';
  let inInsUnits = false;
  let detectedUnit: DxfUnit | null = null;
  const lines: DxfLine[] = [];
  const texts: DxfText[] = [];
  const layerSet = new Set<string>();

  let curEntity: string | null = null;
  let curLayer = '0';
  let curX1 = 0;
  let curY1 = 0;
  let curX2 = 0;
  let curY2 = 0;
  let curText = '';
  let polyClosed = false;
  let polyVerts: Array<{ x: number; y: number }> = [];
  let inPolyline = false;
  let curVertX = 0;
  let curVertY = 0;
  let hasVertX = false;

  const pushLayer = (l: string) => {
    const clean = l.trim() || '0';
    layerSet.add(clean);
    return clean;
  };

  const flushEntity = () => {
    if (!curEntity) return;
    if (curEntity === 'LINE') {
      const layer = pushLayer(curLayer);
      lines.push({ layer, x1: curX1, y1: curY1, x2: curX2, y2: curY2 });
    } else if (curEntity === 'LWPOLYLINE') {
      const layer = pushLayer(curLayer);
      const count = polyVerts.length;
      for (let i = 0; i < count - 1; i++) {
        lines.push({
          layer,
          x1: polyVerts[i].x,
          y1: polyVerts[i].y,
          x2: polyVerts[i + 1].x,
          y2: polyVerts[i + 1].y,
        });
      }
      if (polyClosed && count >= 3) {
        lines.push({
          layer,
          x1: polyVerts[count - 1].x,
          y1: polyVerts[count - 1].y,
          x2: polyVerts[0].x,
          y2: polyVerts[0].y,
        });
      }
    } else if (curEntity === 'TEXT' || curEntity === 'MTEXT') {
      const layer = pushLayer(curLayer);
      const t = cleanMtext(curText);
      if (t) {
        texts.push({ layer, text: t, x: curX1, y: curY1 });
      }
    }
    curEntity = null;
    curLayer = '0';
    curX1 = 0;
    curY1 = 0;
    curX2 = 0;
    curY2 = 0;
    curText = '';
    polyClosed = false;
    polyVerts = [];
  };

  for (let i = 0; i < pairs.length; i++) {
    const { code, val } = pairs[i];

    if (code === 0 && val === 'SECTION') {
      const next = pairs[i + 1];
      section = next && next.code === 2 ? next.val.toUpperCase() : '';
      continue;
    }
    if (code === 0 && val === 'ENDSEC') {
      flushEntity();
      if (inPolyline) {
        const layer = pushLayer(curLayer);
        for (let k = 0; k < polyVerts.length - 1; k++) {
          lines.push({ layer, x1: polyVerts[k].x, y1: polyVerts[k].y, x2: polyVerts[k + 1].x, y2: polyVerts[k + 1].y });
        }
        inPolyline = false;
        polyVerts = [];
      }
      section = '';
      inInsUnits = false;
      continue;
    }

    if (section === 'HEADER') {
      if (code === 9) {
        inInsUnits = val.toUpperCase() === '$INSUNITS';
      } else if (inInsUnits && code === 70) {
        const u = Number(val);
        if (u === 1) detectedUnit = 'in';
        else if (u === 2) detectedUnit = 'ft';
        else if (u === 4) detectedUnit = 'mm';
        else if (u === 6) detectedUnit = 'm';
        inInsUnits = false;
      }
      continue;
    }

    if (section === 'TABLES' && code === 2 && val.toUpperCase() === 'LAYER') {
      continue;
    }

    if (section !== 'ENTITIES') continue;

    if (code === 0) {
      if (inPolyline) {
        if (val === 'VERTEX') {
          if (hasVertX) {
            polyVerts.push({ x: curVertX, y: curVertY });
          }
          curVertX = 0;
          curVertY = 0;
          hasVertX = false;
          continue;
        }
        if (val === 'SEQEND') {
          if (hasVertX) polyVerts.push({ x: curVertX, y: curVertY });
          const layer = pushLayer(curLayer);
          for (let k = 0; k < polyVerts.length - 1; k++) {
            lines.push({ layer, x1: polyVerts[k].x, y1: polyVerts[k].y, x2: polyVerts[k + 1].x, y2: polyVerts[k + 1].y });
          }
          if (polyClosed && polyVerts.length >= 3) {
            lines.push({
              layer,
              x1: polyVerts[polyVerts.length - 1].x,
              y1: polyVerts[polyVerts.length - 1].y,
              x2: polyVerts[0].x,
              y2: polyVerts[0].y,
            });
          }
          inPolyline = false;
          polyVerts = [];
          polyClosed = false;
          hasVertX = false;
          continue;
        }
      }

      flushEntity();
      const up = val.toUpperCase();
      if (up === 'POLYLINE') {
        inPolyline = true;
        curLayer = '0';
        polyVerts = [];
        polyClosed = false;
        hasVertX = false;
      } else if (up === 'LINE' || up === 'LWPOLYLINE' || up === 'TEXT' || up === 'MTEXT') {
        curEntity = up;
        curLayer = '0';
      }
      continue;
    }

    if (inPolyline) {
      if (code === 8) curLayer = val;
      else if (code === 70) polyClosed = (Number(val) & 1) === 1;
      else if (code === 10) {
        curVertX = Number(val) || 0;
        hasVertX = true;
      } else if (code === 20) {
        curVertY = Number(val) || 0;
      }
      continue;
    }

    if (!curEntity) continue;

    if (code === 8) curLayer = val;
    else if (curEntity === 'LINE') {
      if (code === 10) curX1 = Number(val) || 0;
      else if (code === 20) curY1 = Number(val) || 0;
      else if (code === 11) curX2 = Number(val) || 0;
      else if (code === 21) curY2 = Number(val) || 0;
    } else if (curEntity === 'LWPOLYLINE') {
      if (code === 70) polyClosed = (Number(val) & 1) === 1;
      else if (code === 10) polyVerts.push({ x: Number(val) || 0, y: 0 });
      else if (code === 20 && polyVerts.length > 0) {
        polyVerts[polyVerts.length - 1].y = Number(val) || 0;
      }
    } else if (curEntity === 'TEXT' || curEntity === 'MTEXT') {
      if (code === 10) curX1 = Number(val) || 0;
      else if (code === 20) curY1 = Number(val) || 0;
      else if (code === 1 || code === 3) curText += val;
    }
  }

  flushEntity();

  return {
    fileName,
    layers: Array.from(layerSet).sort((a, b) => a.localeCompare(b)),
    detectedUnit,
    lines,
    texts,
  };
}

export function pickDefaultLayer(layers: string[], preferredExact: string, fallbacks: string[]): string {
  const lowerExact = preferredExact.toLowerCase();
  const exact = layers.find((l) => l.toLowerCase() === lowerExact);
  if (exact) return exact;
  for (const fb of fallbacks) {
    const found = layers.find((l) => l.toLowerCase().includes(fb.toLowerCase()));
    if (found) return found;
  }
  return layers[0] ?? preferredExact;
}

function mergeIntervals(
  intervals: Array<{ startFt: number; endFt: number; offsetFromGridFt: number; isInterior: boolean }>,
  mergeGapFt = 0.2
): AnalyzedWallSegment[] {
  if (intervals.length === 0) return [];
  // Group by (isInterior, approximate offset band) so interior/offset walls keep distinct tags
  const sorted = [...intervals]
    .map((x) => ({
      startFt: Math.min(x.startFt, x.endFt),
      endFt: Math.max(x.startFt, x.endFt),
      offsetFromGridFt: x.offsetFromGridFt,
      isInterior: x.isInterior,
    }))
    .sort((a, b) => a.startFt - b.startFt);
  const out: AnalyzedWallSegment[] = [];
  let cur = { ...sorted[0] };
  for (let i = 1; i < sorted.length; i++) {
    const nx = sorted[i];
    const sameKind =
      nx.isInterior === cur.isInterior &&
      Math.abs(nx.offsetFromGridFt - cur.offsetFromGridFt) <= 0.25;
    if (sameKind && nx.startFt <= cur.endFt + mergeGapFt) {
      cur.endFt = Math.max(cur.endFt, nx.endFt);
      cur.offsetFromGridFt = Math.max(cur.offsetFromGridFt, nx.offsetFromGridFt);
    } else {
      out.push({
        startFt: cur.startFt,
        endFt: cur.endFt,
        lengthFt: cur.endFt - cur.startFt,
        offsetFromGridFt: Number(cur.offsetFromGridFt.toFixed(2)),
        isInterior: cur.isInterior,
      });
      cur = { ...nx };
    }
  }
  out.push({
    startFt: cur.startFt,
    endFt: cur.endFt,
    lengthFt: cur.endFt - cur.startFt,
    offsetFromGridFt: Number(cur.offsetFromGridFt.toFixed(2)),
    isInterior: cur.isInterior,
  });
  return out.filter((s) => s.lengthFt >= 0.5);
}

export function analyzeDxfFloorPlan(
  parsed: ParsedDxf,
  opts: {
    gridLayer: string;
    wallLayer: string;
    interiorWallLayer?: string;
    unit: DxfUnit;
    matchToleranceFt?: number;
    offsetLimitFt?: number;
  }
): AnalyzedDxfPlan {
  const warnings: string[] = [];
  const scaleToFt = UNIT_TO_FT[opts.unit];
  const tolFt = Math.max(0.1, opts.matchToleranceFt ?? 0.75);
  const offsetLimitFt = Math.max(tolFt, opts.offsetLimitFt ?? 4.0);
  const clusterTolFt = 0.5;
  const gLayer = opts.gridLayer.toLowerCase();
  const wLayer = opts.wallLayer.toLowerCase();
  const iLayer = opts.interiorWallLayer?.trim().toLowerCase() ?? '';

  const gridLinesRaw = parsed.lines.filter((l) => l.layer.toLowerCase() === gLayer);
  const wallLinesRaw = [
    ...parsed.lines
      .filter((l) => l.layer.toLowerCase() === wLayer)
      .map((l) => ({ ...l, isInterior: false })),
    ...(iLayer && iLayer !== wLayer
      ? parsed.lines
          .filter((l) => l.layer.toLowerCase() === iLayer)
          .map((l) => ({ ...l, isInterior: true }))
      : []),
  ];

  if (gridLinesRaw.length === 0) {
    warnings.push(`No grid lines found on layer "${opts.gridLayer}".`);
  }
  if (wallLinesRaw.length === 0) {
    warnings.push(
      `No wall lines found on layer "${opts.wallLayer}"${iLayer ? ` or "${opts.interiorWallLayer}"` : ''}.`
    );
  }

  // Classify grid lines as horizontal or vertical (in ft)
  type SegFt = { x1: number; y1: number; x2: number; y2: number; len: number };
  const hSegs: SegFt[] = [];
  const vSegs: SegFt[] = [];

  for (const l of gridLinesRaw) {
    const x1 = l.x1 * scaleToFt;
    const y1 = l.y1 * scaleToFt;
    const x2 = l.x2 * scaleToFt;
    const y2 = l.y2 * scaleToFt;
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const len = Math.hypot(dx, dy);
    if (len < 1.0) continue;
    if (dy <= dx * 0.05) hSegs.push({ x1, y1, x2, y2, len });
    else if (dx <= dy * 0.05) vSegs.push({ x1, y1, x2, y2, len });
  }

  const clusterAxis = (segs: SegFt[], axis: 'H' | 'V') => {
    const sorted = [...segs].sort((a, b) =>
      axis === 'H' ? (a.y1 + a.y2) / 2 - (b.y1 + b.y2) / 2 : (a.x1 + a.x2) / 2 - (b.x1 + b.x2) / 2
    );
    const groups: Array<{ posSum: number; count: number; minAlong: number; maxAlong: number }> = [];
    for (const s of sorted) {
      const pos = axis === 'H' ? (s.y1 + s.y2) / 2 : (s.x1 + s.x2) / 2;
      const along1 = axis === 'H' ? Math.min(s.x1, s.x2) : Math.min(s.y1, s.y2);
      const along2 = axis === 'H' ? Math.max(s.x1, s.x2) : Math.max(s.y1, s.y2);
      const match = groups.find((g) => Math.abs(g.posSum / g.count - pos) <= clusterTolFt);
      if (match) {
        match.posSum += pos;
        match.count += 1;
        match.minAlong = Math.min(match.minAlong, along1);
        match.maxAlong = Math.max(match.maxAlong, along2);
      } else {
        groups.push({ posSum: pos, count: 1, minAlong: along1, maxAlong: along2 });
      }
    }
    return groups.map((g) => ({
      pos: g.posSum / g.count,
      minAlong: g.minAlong,
      maxAlong: g.maxAlong,
    }));
  };

  // Top-to-bottom for Horizontal grids (A, B, C...) matches architectural plan view
  const hClusters = clusterAxis(hSegs, 'H').sort((a, b) => b.pos - a.pos);
  // Left-to-right for Vertical grids (1, 2, 3...)
  const vClusters = clusterAxis(vSegs, 'V').sort((a, b) => a.pos - b.pos);

  // Candidate grid label texts (prefer grid layer or text/label/anno layers)
  const labelTexts = parsed.texts
    .filter((t) => {
      const ly = t.layer.toLowerCase();
      return (
        ly === gLayer ||
        ly.includes('grid') ||
        ly.includes('bubble') ||
        ly.includes('anno') ||
        ly.includes('label') ||
        ly.includes('text')
      );
    })
    .map((t) => ({
      label: normalizeGridLabel(t.text),
      x: t.x * scaleToFt,
      y: t.y * scaleToFt,
    }))
    .filter((t) => t.label.length > 0 && t.label.length <= 8);

  const usedTexts = new Set<number>();

  const findGridLabel = (
    axis: 'H' | 'V',
    pos: number,
    minAlong: number,
    maxAlong: number,
    fallbackIdx: number
  ): string => {
    let bestIdx = -1;
    let bestDist = Infinity;
    const maxPerpDist = 4.0;
    labelTexts.forEach((t, idx) => {
      if (usedTexts.has(idx)) return;
      const perp = axis === 'H' ? Math.abs(t.y - pos) : Math.abs(t.x - pos);
      if (perp > maxPerpDist) return;
      const along = axis === 'H' ? t.x : t.y;
      const distToEnd = Math.min(Math.abs(along - minAlong), Math.abs(along - maxAlong));
      if (along > minAlong + 6 && along < maxAlong - 6) return;
      const score = perp * 2 + distToEnd;
      if (distToEnd <= 15 && score < bestDist) {
        bestDist = score;
        bestIdx = idx;
      }
    });
    if (bestIdx >= 0) {
      usedTexts.add(bestIdx);
      return labelTexts[bestIdx].label;
    }
    if (axis === 'H') {
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      return letters[fallbackIdx] ?? `G${fallbackIdx + 1}`;
    }
    return String(fallbackIdx + 1);
  };

  type RawWallRef = { startFt: number; endFt: number; offsetFromGridFt: number; isInterior: boolean };
  const hDefs = hClusters.map((c, i) => ({
    label: findGridLabel('H', c.pos, c.minAlong, c.maxAlong, i),
    rawPos: c.pos,
    wallsRaw: [] as RawWallRef[],
  }));

  const vDefs = vClusters.map((c, i) => ({
    label: findGridLabel('V', c.pos, c.minAlong, c.maxAlong, i),
    rawPos: c.pos,
    wallsRaw: [] as RawWallRef[],
  }));

  const matchedWalls: AnalyzedDxfPlan['matchedWalls'] = [];
  const unmatchedWalls: AnalyzedDxfPlan['unmatchedWalls'] = [];
  let offsetWallCount = 0;
  let interiorWallCount = 0;

  for (const w of wallLinesRaw) {
    const x1 = w.x1 * scaleToFt;
    const y1 = w.y1 * scaleToFt;
    const x2 = w.x2 * scaleToFt;
    const y2 = w.y2 * scaleToFt;
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    if (Math.hypot(dx, dy) < 0.4) continue;

    if (dy <= dx * 0.08 && hDefs.length > 0) {
      const wy = (y1 + y2) / 2;
      let best = hDefs[0];
      let bestD = Math.abs(hDefs[0].rawPos - wy);
      for (const h of hDefs) {
        const d = Math.abs(h.rawPos - wy);
        if (d < bestD) {
          bestD = d;
          best = h;
        }
      }
      if (bestD <= offsetLimitFt) {
        const isOffset = bestD > tolFt;
        if (isOffset) offsetWallCount++;
        if (w.isInterior) interiorWallCount++;
        best.wallsRaw.push({
          startFt: Math.min(x1, x2),
          endFt: Math.max(x1, x2),
          offsetFromGridFt: bestD,
          isInterior: w.isInterior,
        });
        matchedWalls.push({
          x1Ft: x1,
          y1Ft: y1,
          x2Ft: x2,
          y2Ft: y2,
          gridLabel: best.label,
          axis: 'H',
          offsetFromGridFt: Number(bestD.toFixed(2)),
          isInterior: w.isInterior,
          isOffset,
        });
        continue;
      }
    } else if (dx <= dy * 0.08 && vDefs.length > 0) {
      const wx = (x1 + x2) / 2;
      let best = vDefs[0];
      let bestD = Math.abs(vDefs[0].rawPos - wx);
      for (const v of vDefs) {
        const d = Math.abs(v.rawPos - wx);
        if (d < bestD) {
          bestD = d;
          best = v;
        }
      }
      if (bestD <= offsetLimitFt) {
        const isOffset = bestD > tolFt;
        if (isOffset) offsetWallCount++;
        if (w.isInterior) interiorWallCount++;
        best.wallsRaw.push({
          startFt: Math.min(y1, y2),
          endFt: Math.max(y1, y2),
          offsetFromGridFt: bestD,
          isInterior: w.isInterior,
        });
        matchedWalls.push({
          x1Ft: x1,
          y1Ft: y1,
          x2Ft: x2,
          y2Ft: y2,
          gridLabel: best.label,
          axis: 'V',
          offsetFromGridFt: Number(bestD.toFixed(2)),
          isInterior: w.isInterior,
          isOffset,
        });
        continue;
      }
    }
    unmatchedWalls.push({ x1Ft: x1, y1Ft: y1, x2Ft: x2, y2Ft: y2, isInterior: w.isInterior });
  }

  if (offsetWallCount > 0) {
    warnings.push(
      `${offsetWallCount} wall segment${offsetWallCount === 1 ? '' : 's'} offset ${tolFt}–${offsetLimitFt} ft from nearest grid — pulled onto grid; verify out-of-plane collector/blocking transfer.`
    );
  }
  if (interiorWallCount > 0) {
    warnings.push(
      `${interiorWallCount} interior shear wall segment${interiorWallCount === 1 ? '' : 's'} (${opts.interiorWallLayer || 'interior'}) imported — verify diaphragm connection, drag struts, and foundation/thickened slab below.`
    );
  }
  if (unmatchedWalls.length > 0) {
    warnings.push(
      `${unmatchedWalls.length} wall segment${unmatchedWalls.length === 1 ? '' : 's'} are more than ${offsetLimitFt} ft from any grid line (not imported).`
    );
  }

  const hAxes: GridAxisDef[] = hDefs.map((h, i) => ({
    id: `dh-${i}`,
    label: h.label,
    spacingToNextFt: i < hDefs.length - 1 ? Number(Math.abs(hDefs[i].rawPos - hDefs[i + 1].rawPos).toFixed(2)) : 0,
  }));
  const vAxes: GridAxisDef[] = vDefs.map((v, i) => ({
    id: `dv-${i}`,
    label: v.label,
    spacingToNextFt: i < vDefs.length - 1 ? Number(Math.abs(vDefs[i + 1].rawPos - vDefs[i].rawPos).toFixed(2)) : 0,
  }));

  const hSum = computeAxisTributaries(hAxes);
  const vSum = computeAxisTributaries(vAxes);

  const horizontalGrids: AnalyzedGridLine[] = hDefs.map((h, i) => {
    const wallsFt = mergeIntervals(h.wallsRaw);
    return {
      axis: 'H',
      label: h.label,
      rawPos: h.rawPos,
      positionFt: hSum.items[i]?.positionFt ?? 0,
      spacingToNextFt: hSum.items[i]?.spacingToNextFt ?? 0,
      tributaryWidthFt: hSum.items[i]?.tributaryWidthFt ?? 0,
      wallsFt,
      totalWallLengthFt: wallsFt.reduce((s, w) => s + w.lengthFt, 0),
    };
  });

  const verticalGrids: AnalyzedGridLine[] = vDefs.map((v, i) => {
    const wallsFt = mergeIntervals(v.wallsRaw);
    return {
      axis: 'V',
      label: v.label,
      rawPos: v.rawPos,
      positionFt: vSum.items[i]?.positionFt ?? 0,
      spacingToNextFt: vSum.items[i]?.spacingToNextFt ?? 0,
      tributaryWidthFt: vSum.items[i]?.tributaryWidthFt ?? 0,
      wallsFt,
      totalWallLengthFt: wallsFt.reduce((s, w) => s + w.lengthFt, 0),
    };
  });

  const allXs = [
    ...hSegs.flatMap((s) => [s.x1, s.x2]),
    ...vSegs.flatMap((s) => [s.x1, s.x2]),
    ...matchedWalls.flatMap((w) => [w.x1Ft, w.x2Ft]),
    ...unmatchedWalls.flatMap((w) => [w.x1Ft, w.x2Ft]),
  ];
  const allYs = [
    ...hSegs.flatMap((s) => [s.y1, s.y2]),
    ...vSegs.flatMap((s) => [s.y1, s.y2]),
    ...matchedWalls.flatMap((w) => [w.y1Ft, w.y2Ft]),
    ...unmatchedWalls.flatMap((w) => [w.y1Ft, w.y2Ft]),
  ];

  const minX = allXs.length > 0 ? Math.min(...allXs) : 0;
  const maxX = allXs.length > 0 ? Math.max(...allXs) : 40;
  const minY = allYs.length > 0 ? Math.min(...allYs) : 0;
  const maxY = allYs.length > 0 ? Math.max(...allYs) : 30;

  let exteriorWallLf = 0;
  let interiorWallLf = 0;
  for (const w of matchedWalls) {
    const len = Math.hypot(w.x2Ft - w.x1Ft, w.y2Ft - w.y1Ft);
    if (w.isInterior) interiorWallLf += len;
    else exteriorWallLf += len;
  }
  for (const w of unmatchedWalls) {
    const len = Math.hypot(w.x2Ft - w.x1Ft, w.y2Ft - w.y1Ft);
    if (w.isInterior) interiorWallLf += len;
    else exteriorWallLf += len;
  }

  const detectedOpenings: DetectedOpening[] = [];
  const roundSpanUp = (wFt: number) =>
    SPAN_OPTIONS.find((s) => s >= wFt - 0.05) ?? SPAN_OPTIONS[SPAN_OPTIONS.length - 1];

  for (const ax of [...horizontalGrids, ...verticalGrids]) {
    const sorted = [...ax.wallsFt].sort((a, b) => a.startFt - b.startFt);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (a.isInterior !== b.isInterior) continue;
      const gap = b.startFt - a.endFt;
      if (gap >= 1.5 && gap <= 20.5) {
        const midAlong = (a.endFt + b.startFt) / 2;
        const planXFt = ax.axis === 'H' ? midAlong : ax.rawPos;
        const planYFt = ax.axis === 'H' ? ax.rawPos : midAlong;
        detectedOpenings.push({
          gridLabel: ax.label,
          axis: ax.axis,
          startFt: Number(a.endFt.toFixed(2)),
          endFt: Number(b.startFt.toFixed(2)),
          widthFt: Number(gap.toFixed(2)),
          scheduleSpanFt: roundSpanUp(gap),
          isInterior: a.isInterior,
          planXFt: Number(planXFt.toFixed(2)),
          planYFt: Number(planYFt.toFixed(2)),
        });
      }
    }
  }

  // Sort clockwise starting from top-left corner (minX, maxY in DXF coords where Y points up)
  const planSpanX = Math.max(maxX - minX, 1);
  const planSpanY = Math.max(maxY - minY, 1);
  const edgeTol = Math.min(planSpanX, planSpanY) * 0.25;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const clockwiseKey = (op: DetectedOpening): [number, number] => {
    const cx = op.planXFt ?? centerX;
    const cy = op.planYFt ?? centerY;
    // 0: Top edge (left -> right)
    if (maxY - cy <= edgeTol && op.axis === 'H') return [0, cx];
    // 1: Right edge (top -> bottom)
    if (maxX - cx <= edgeTol && op.axis === 'V') return [1, -cy];
    // 2: Bottom edge (right -> left)
    if (cy - minY <= edgeTol && op.axis === 'H') return [2, -cx];
    // 3: Left edge (bottom -> top)
    if (cx - minX <= edgeTol && op.axis === 'V') return [3, cy];
    // 4: Interior openings — clockwise angle around plan center starting from top-left (-3*pi/4 in Y-down screen coords)
    const angleFromTopLeft =
      ((Math.atan2(centerY - cy, cx - centerX) + (3 * Math.PI) / 4) % (2 * Math.PI) + 2 * Math.PI) %
      (2 * Math.PI);
    return [4, angleFromTopLeft];
  };

  detectedOpenings.sort((a, b) => {
    const [ea, va] = clockwiseKey(a);
    const [eb, vb] = clockwiseKey(b);
    return ea !== eb ? ea - eb : va - vb;
  });

  return {
    unit: opts.unit,
    scaleToFt,
    boundsFt: { minX, minY, maxX, maxY },
    totalWidthFt: vSum.totalSpanFt || maxX - minX,
    totalHeightFt: hSum.totalSpanFt || maxY - minY,
    horizontalGrids,
    verticalGrids,
    matchedWalls,
    unmatchedWalls,
    offsetWallCount,
    interiorWallCount,
    exteriorWallLf: Number(exteriorWallLf.toFixed(1)),
    interiorWallLf: Number(interiorWallLf.toFixed(1)),
    detectedOpenings,
    warnings,
  };
}

export interface AutoDesignResult {
  nextState: LateralProjectState;
  importedGridCount: number;
  passingCount: number;
  failingCount: number;
  deadLoadSummary?: string;
  detectedHeaders: ScheduleItem[];
  levelPlans?: Partial<Record<StoryLevel, AnalyzedDxfPlan>>;
}

/**
 * Converts analyzed DXF floor plans (1..3 stories) into full project state,
 * picks lowest passing SW code (SW1..SW5) per grid line, and carries down
 * T_above from upper stories automatically.
 */
export function buildAutoDesignedState(
  prevState: LateralProjectState,
  levelPlans: Partial<Record<StoryLevel, AnalyzedDxfPlan>>,
  opts: {
    defaultWallHeightFt: number;
    autoSelectSw: boolean;
    importMode?: 'SEG' | 'PERF_AUTO';
  }
): AutoDesignResult {
  const levelsOrderTopDown: StoryLevel[] = ['Third Story', 'Second Story', 'First Story'];
  const activeLevels = levelsOrderTopDown.filter((lvl) => Boolean(levelPlans[lvl]));
  const primaryPlan = levelPlans['First Story'] ?? levelPlans['Second Story'] ?? levelPlans['Third Story'];

  if (!primaryPlan) {
    return { nextState: prevState, importedGridCount: 0, passingCount: 0, failingCount: 0, detectedHeaders: [] };
  }

  const stories: StoryCount = levelPlans['Third Story']
    ? 'Three Stories'
    : levelPlans['Second Story']
      ? 'Two Stories'
      : 'One Story';

  const horizontalGrids: GridAxisDef[] = primaryPlan.horizontalGrids.map((h) => ({
    id: createId('hg'),
    label: h.label,
    spacingToNextFt: h.spacingToNextFt,
  }));
  const verticalGrids: GridAxisDef[] = primaryPlan.verticalGrids.map((v) => ({
    id: createId('vg'),
    label: v.label,
    spacingToNextFt: v.spacingToNextFt,
  }));

  const windRes = calcWindPressure(
    {
      ...prevState.wind,
      lengthFt: Number(primaryPlan.totalWidthFt.toFixed(2)) || prevState.wind.lengthFt,
      widthFt: Number(primaryPlan.totalHeightFt.toFixed(2)) || prevState.wind.widthFt,
    },
    prevState.project.asceEdition
  );
  const seisRes = calcSeismicLoads(
    { ...prevState.seismic, stories },
    prevState.project.asceEdition
  );
  const caps = calcShearCapacities(prevState.shearConfig);

  const builtGridLines: GridLineItem[] = [];
  const aboveTensionByTag = new Map<string, number>();

  for (const lvl of activeLevels) {
    const plan = levelPlans[lvl]!;
    const allAxes = [...plan.horizontalGrids, ...plan.verticalGrids];
    for (const ax of allAxes) {
      const totalSpanFt = ax.axis === 'H' ? plan.totalHeightFt : plan.totalWidthFt;
      const tAbove = aboveTensionByTag.get(ax.label.toUpperCase()) ?? 0;

      const sortedWalls = [...ax.wallsFt].sort((a, b) => a.startFt - b.startFt);
      const effectiveMode = opts.importMode ?? 'PERF_AUTO';
      const canUsePerf =
        effectiveMode === 'PERF_AUTO' &&
        sortedWalls.length >= 2 &&
        sortedWalls[sortedWalls.length - 1].endFt - sortedWalls[0].startFt >
          sortedWalls.reduce((s, w) => s + w.lengthFt, 0) + 0.5;

      const makeSegWalls = (code: ShearWallCode): SegWallRow[] =>
        sortedWalls.map((w) => ({
          id: createId('sw'),
          swCode: code,
          lengthFt: Number(w.lengthFt.toFixed(2)),
          heightFt: opts.defaultWallHeightFt,
          tensionAboveLb: tAbove > 0 ? Math.round(tAbove) : 0,
          offsetFromGridFt: w.offsetFromGridFt > 0.75 ? Number(w.offsetFromGridFt.toFixed(2)) : undefined,
          isInterior: w.isInterior || undefined,
        }));

      const makePerfWalls = (code: ShearWallCode) => [
        {
          id: createId('pw'),
          swCode: code,
          perfLengthFt: Number(
            (sortedWalls[sortedWalls.length - 1].endFt - sortedWalls[0].startFt).toFixed(2)
          ),
          fullHeightLengthFt: Number(
            sortedWalls.reduce((s, w) => s + w.lengthFt, 0).toFixed(2)
          ),
          shortestSegFt: Number(
            Math.min(...sortedWalls.map((w) => w.lengthFt)).toFixed(2)
          ),
          wallHeightFt: opts.defaultWallHeightFt,
          openingHeightFt: Number(Math.min(opts.defaultWallHeightFt - 1, 6.67).toFixed(2)),
          tensionAboveLb: tAbove > 0 ? Math.round(tAbove) : 0,
          offsetFromGridFt: (() => {
            const mx = Math.max(...sortedWalls.map((w) => w.offsetFromGridFt));
            return mx > 0.75 ? Number(mx.toFixed(2)) : undefined;
          })(),
          isInterior: sortedWalls.every((w) => w.isInterior) ? true : undefined,
        },
      ];

      const allInterior =
        sortedWalls.length > 0 && sortedWalls.every((w) => w.isInterior);

      let gl: GridLineItem = {
        id: createId('gl'),
        name: `GRID ${ax.label.toUpperCase()}`,
        method: canUsePerf ? 'PERF' : 'SEG',
        story: lvl,
        windHeight1Ft: opts.defaultWallHeightFt,
        windWidth1Ft: Number(ax.tributaryWidthFt.toFixed(2)),
        windHeight2Ft: 0,
        windWidth2Ft: 0,
        totalBuildingWidthFt: Number(totalSpanFt.toFixed(2)) || 40,
        seismicTribWidthFt: Number(ax.tributaryWidthFt.toFixed(2)),
        perfWalls: canUsePerf ? makePerfWalls('SW1') : [],
        segWalls: canUsePerf ? [] : makeSegWalls('SW1'),
        tieType: 'Hold Down',
        overturningSource: 'Governing',
        isInterior: allInterior ? true : undefined,
      };

      if (opts.autoSelectSw && sortedWalls.length > 0) {
        const candidates: ShearWallCode[] = ['SW1', 'SW2', 'SW3', 'SW4', 'SW5'];
        const tryFindPassing = (trialBase: GridLineItem): { found: boolean; chosen: ShearWallCode } => {
          for (const code of candidates) {
            const trial: GridLineItem = {
              ...trialBase,
              perfWalls: trialBase.perfWalls.map((pw) => ({ ...pw, swCode: code })),
              segWalls: trialBase.segWalls.map((sw) => ({ ...sw, swCode: code })),
            };
            const r = calcGridLine(
              trial,
              windRes.designPressurePsf,
              seisRes,
              caps,
              prevState.seismic.sds,
              prevState.seismic.sdc,
              prevState.project.sdpwsEdition,
              prevState.project.asceEdition,
              prevState.project.buildingCode
            );
            if (r.windPass && r.seismicPass) {
              return { found: true, chosen: code };
            }
          }
          return { found: false, chosen: 'SW5' };
        };

        const firstTry = tryFindPassing(gl);
        if (firstTry.found || !canUsePerf) {
          gl = {
            ...gl,
            perfWalls: gl.perfWalls.map((pw) => ({ ...pw, swCode: firstTry.chosen })),
            segWalls: gl.segWalls.map((sw) => ({ ...sw, swCode: firstTry.chosen })),
          };
        } else {
          // Perforated failed even at SW5 — auto-convert to Segmented walls and re-select SW code
          const segBase: GridLineItem = {
            ...gl,
            method: 'SEG',
            perfWalls: [],
            segWalls: makeSegWalls('SW1'),
          };
          const segTry = tryFindPassing(segBase);
          gl = {
            ...segBase,
            segWalls: segBase.segWalls.map((sw) => ({ ...sw, swCode: segTry.chosen })),
          };
        }
      }

      const finalRes = calcGridLine(
        gl,
        windRes.designPressurePsf,
        seisRes,
        caps,
        prevState.seismic.sds,
        prevState.seismic.sdc,
        prevState.project.sdpwsEdition,
        prevState.project.asceEdition,
        prevState.project.buildingCode
      );
      aboveTensionByTag.set(ax.label.toUpperCase(), finalRes.holdDown.tensionForceTLb);
      builtGridLines.push(gl);
    }
  }

  let passingCount = 0;
  let failingCount = 0;
  for (const gl of builtGridLines) {
    const r = calcGridLine(
      gl,
      windRes.designPressurePsf,
      seisRes,
      caps,
      prevState.seismic.sds,
      prevState.seismic.sdc,
      prevState.project.sdpwsEdition,
      prevState.project.asceEdition,
      prevState.project.buildingCode
    );
    if (r.windPass && r.seismicPass && (r.holdDown.notRequired || Boolean(r.holdDown.selectedModel))) {
      passingCount++;
    } else {
      failingCount++;
    }
  }

  const h = Math.max(4, opts.defaultWallHeightFt || 9);
  const halfH = Number((h / 2).toFixed(2));
  const bldgL = Number(primaryPlan.totalWidthFt.toFixed(1)) || prevState.wind.lengthFt;
  const bldgW = Number(primaryPlan.totalHeightFt.toFixed(1)) || prevState.wind.widthFt;

  const p1 = levelPlans['First Story'];
  const p2 = levelPlans['Second Story'];
  const p3 = levelPlans['Third Story'];

  const makeDiaphragmLoads = (
    topSource: 'Roof' | 'Floor Diaphragm',
    extLf: number,
    intLf: number,
    preserveSnow = false
  ) => {
    const rows: DeadLoadRow[] = [
      { id: createId('dl'), source: topSource, lengthFt: bldgL, widthFt: bldgW },
    ];
    if (preserveSnow) {
      const existingSnow = prevState.seismic.roofLoads.find((r) => r.source === 'Roof - Snow');
      if (existingSnow) rows.push(existingSnow);
    }
    if (extLf > 0) {
      rows.push({
        id: createId('dl'),
        source: 'Exterior Walls',
        lengthFt: Number(extLf.toFixed(1)),
        widthFt: halfH,
      });
    }
    if (intLf > 0) {
      rows.push({
        id: createId('dl'),
        source: 'Interior Walls',
        lengthFt: Number(intLf.toFixed(1)),
        widthFt: halfH,
      });
    }
    return rows;
  };

  let roofLoads = prevState.seismic.roofLoads;
  let upperFloorLoads = prevState.seismic.upperFloorLoads;
  let secondFloorLoads = prevState.seismic.secondFloorLoads;
  const summaryParts: string[] = [];

  if (stories === 'One Story' && p1) {
    roofLoads = makeDiaphragmLoads('Roof', p1.exteriorWallLf, p1.interiorWallLf, true);
    summaryParts.push(`Roof: ${p1.exteriorWallLf} LF ext / ${p1.interiorWallLf} LF int`);
  } else if (stories === 'Two Stories') {
    const topExt = p2?.exteriorWallLf ?? p1?.exteriorWallLf ?? 0;
    const topInt = p2?.interiorWallLf ?? p1?.interiorWallLf ?? 0;
    const botExt = p1?.exteriorWallLf ?? topExt;
    const botInt = p1?.interiorWallLf ?? topInt;
    roofLoads = makeDiaphragmLoads('Roof', topExt, topInt, true);
    upperFloorLoads = makeDiaphragmLoads('Floor Diaphragm', topExt + botExt, topInt + botInt);
    summaryParts.push(`Roof: ${topExt} LF ext / ${topInt} LF int`);
    summaryParts.push(`2nd Flr: ${(topExt + botExt).toFixed(1)} LF ext / ${(topInt + botInt).toFixed(1)} LF int`);
  } else if (stories === 'Three Stories') {
    const l3Ext = p3?.exteriorWallLf ?? 0;
    const l3Int = p3?.interiorWallLf ?? 0;
    const l2Ext = p2?.exteriorWallLf ?? l3Ext;
    const l2Int = p2?.interiorWallLf ?? l3Int;
    const l1Ext = p1?.exteriorWallLf ?? l2Ext;
    const l1Int = p1?.interiorWallLf ?? l2Int;
    roofLoads = makeDiaphragmLoads('Roof', l3Ext, l3Int, true);
    upperFloorLoads = makeDiaphragmLoads('Floor Diaphragm', l3Ext + l2Ext, l3Int + l2Int);
    secondFloorLoads = makeDiaphragmLoads('Floor Diaphragm', l2Ext + l1Ext, l2Int + l1Int);
    summaryParts.push(`Roof: ${l3Ext} LF ext / ${l3Int} LF int`);
    summaryParts.push(`3rd Flr: ${(l3Ext + l2Ext).toFixed(1)} LF ext / ${(l3Int + l2Int).toFixed(1)} LF int`);
    summaryParts.push(`2nd Flr: ${(l2Ext + l1Ext).toFixed(1)} LF ext / ${(l2Int + l1Int).toFixed(1)} LF int`);
  }

  const snapSnow = (psf: number) => {
    const rounded = Math.max(0, Math.round(psf / 10) * 10);
    return ALL_SNOW_OPTIONS.includes(rounded) ? rounded : Math.min(150, rounded);
  };
  const headerSnow = snapSnow(prevState.seismic.baseSnowPsf);
  const headerExp: WindExposure = prevState.wind.exposure;
  const levelsBottomUp: StoryLevel[] = ['First Story', 'Second Story', 'Third Story'];
  const topLevel = activeLevels[0]; // activeLevels is top-down
  const detectedHeaders: ScheduleItem[] = [];
  for (let lvlIdx = 0; lvlIdx < levelsBottomUp.length; lvlIdx++) {
    const lvl = levelsBottomUp[lvlIdx];
    const plan = levelPlans[lvl];
    if (!plan) continue;
    const isTop = lvl === topLevel;
    const levelPrefix = (lvlIdx + 1) * 100; // 100, 200, 300
    plan.detectedOpenings.forEach((op, i) => {
      const mark = `HB${levelPrefix + i + 1}`;
      detectedHeaders.push({
        id: createId('hd'),
        level: lvl,
        mark,
        qty: 1,
        exposure: headerExp,
        span_ft: op.scheduleSpanFt,
        roof_trib_ft: isTop ? 15 : 0,
        floor_trib_ft: isTop ? 0 : 15,
        roof_snow: headerSnow,
        wall_height_ft: h,
        opening_height_in: DEFAULT_OPENING_HEIGHT_IN,
        snowType: 'heated',
        note: `GRID ${op.gridLabel} · ${op.widthFt.toFixed(1)}′ opening (${op.isInterior ? 'S-nonbearing' : 'S-Bearingwalls'})`,
      });
    });
  }

  return {
    nextState: {
      ...prevState,
      wind: {
        ...prevState.wind,
        lengthFt: Number(primaryPlan.totalWidthFt.toFixed(2)) || prevState.wind.lengthFt,
        widthFt: Number(primaryPlan.totalHeightFt.toFixed(2)) || prevState.wind.widthFt,
      },
      seismic: {
        ...prevState.seismic,
        stories,
        roofLoads,
        upperFloorLoads,
        secondFloorLoads,
      },
      gridPlan: {
        horizontalGrids: horizontalGrids.length >= 2 ? horizontalGrids : prevState.gridPlan.horizontalGrids,
        verticalGrids: verticalGrids.length >= 2 ? verticalGrids : prevState.gridPlan.verticalGrids,
      },
      gridLines: builtGridLines,
    },
    importedGridCount: builtGridLines.length,
    passingCount,
    failingCount,
    deadLoadSummary: summaryParts.length > 0 ? summaryParts.join(' · ') : undefined,
    detectedHeaders,
    levelPlans,
  };
}

/** Generates a clean sample DXF (feet) with S-Grids and S-Bearingwalls for testing */
export function generateSampleDxfString(): string {
  const out: string[] = [];
  const push = (code: number, val: string | number) => {
    out.push(String(code), String(val));
  };
  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    push(0, 'LINE');
    push(8, layer);
    push(10, x1); push(20, y1);
    push(11, x2); push(21, y2);
  };
  const addText = (layer: string, x: number, y: number, text: string) => {
    push(0, 'TEXT');
    push(8, layer);
    push(10, x); push(20, y);
    push(40, 1.5);
    push(1, text);
  };

  push(0, 'SECTION'); push(2, 'HEADER');
  push(9, '$INSUNITS'); push(70, 2); // feet
  push(0, 'ENDSEC');

  push(0, 'SECTION'); push(2, 'ENTITIES');
  // Horizontal grids on S-Grids: A (y=30), B (y=15), C (y=0)
  addLine('S-Grids', -3, 30, 43, 30); addText('S-Grids', -5.5, 30, 'A');
  addLine('S-Grids', -3, 15, 43, 15); addText('S-Grids', -5.5, 15, 'B');
  addLine('S-Grids', -3, 0, 43, 0);   addText('S-Grids', -5.5, 0, 'C');

  // Vertical grids on S-Grids: 1 (x=0), 2 (x=20), 3 (x=40)
  addLine('S-Grids', 0, -3, 0, 33);   addText('S-Grids', 0, 35, '1');
  addLine('S-Grids', 20, -3, 20, 33); addText('S-Grids', 20, 35, '2');
  addLine('S-Grids', 40, -3, 40, 33); addText('S-Grids', 40, 35, '3');

  // Bearing walls on S-Bearingwalls
  addLine('S-Bearingwalls', 0, 30, 12, 30);
  addLine('S-Bearingwalls', 26, 30, 40, 30);
  addLine('S-Bearingwalls', 10, 15, 22, 15);
  addLine('S-Bearingwalls', 0, 0, 14, 0);
  addLine('S-Bearingwalls', 28, 0, 40, 0);

  addLine('S-Bearingwalls', 0, 0, 0, 12);
  addLine('S-Bearingwalls', 0, 18, 0, 30);
  addLine('S-Bearingwalls', 20, 6, 20, 18);
  addLine('S-Bearingwalls', 40, 0, 40, 14);
  addLine('S-Bearingwalls', 40, 20, 40, 30);

  push(0, 'ENDSEC');
  push(0, 'EOF');
  return out.join('\n');
}

const DXF_PRESET_KEY = 'lateral-calcs-dxf-preset-v1';

export interface DxfPreset {
  gridLayer: string;
  wallLayer: string;
  interiorWallLayer: string;
  defaultWallHeightFt: number;
  matchToleranceFt: number;
  importMode: 'SEG' | 'PERF_AUTO';
}

export function loadDxfPreset(): Partial<DxfPreset> {
  try {
    const raw = window.localStorage.getItem(DXF_PRESET_KEY);
    return raw ? (JSON.parse(raw) as Partial<DxfPreset>) : {};
  } catch {
    return {};
  }
}

export function saveDxfPreset(preset: DxfPreset): void {
  try {
    window.localStorage.setItem(DXF_PRESET_KEY, JSON.stringify(preset));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Generates a lightweight ASCII DXF annotation overlay on layer `S-LATERAL-CALLOUT`
 * containing each grid line's governing SW code, HDUE hold-down, and anchor-bolt spacing.
 */
export function generateCalloutDxf(state: LateralProjectState): string {
  const windRes = calcWindPressure(state.wind, state.project.asceEdition);
  const seisRes = calcSeismicLoads(state.seismic, state.project.asceEdition);
  const caps = calcShearCapacities(state.shearConfig);
  const hSum = computeAxisTributaries(state.gridPlan.horizontalGrids);
  const vSum = computeAxisTributaries(state.gridPlan.verticalGrids);

  const out: string[] = [];
  const push = (code: number, val: string | number) => {
    out.push(String(code), String(val));
  };
  const addLine = (layer: string, x1: number, y1: number, x2: number, y2: number) => {
    push(0, 'LINE');
    push(8, layer);
    push(10, Number(x1.toFixed(2))); push(20, Number(y1.toFixed(2)));
    push(11, Number(x2.toFixed(2))); push(21, Number(y2.toFixed(2)));
  };
  const addText = (layer: string, x: number, y: number, text: string, height = 0.85) => {
    push(0, 'TEXT');
    push(8, layer);
    push(10, Number(x.toFixed(2))); push(20, Number(y.toFixed(2)));
    push(40, height);
    push(1, text);
  };

  push(0, 'SECTION'); push(2, 'HEADER');
  push(9, '$INSUNITS'); push(70, 2); // feet
  push(0, 'ENDSEC');
  push(0, 'SECTION'); push(2, 'ENTITIES');

  const totX = Math.max(vSum.totalSpanFt, 10);
  const totY = Math.max(hSum.totalSpanFt, 10);

  // Reference grid lines on S-Grids
  hSum.items.forEach((h) => {
    const y = totY - h.positionFt;
    addLine('S-Grids', -2, y, totX + 2, y);
    addText('S-Grids', -3.5, y - 0.3, h.label, 1.0);
  });
  vSum.items.forEach((v) => {
    addLine('S-Grids', v.positionFt, -2, v.positionFt, totY + 2);
    addText('S-Grids', v.positionFt - 0.3, totY + 3.0, v.label, 1.0);
  });

  // Group callouts by grid tag
  const byTag = new Map<string, string[]>();
  state.gridLines.forEach((gl) => {
    const r = calcGridLine(
      gl,
      windRes.designPressurePsf,
      seisRes,
      caps,
      state.seismic.sds,
      state.seismic.sdc,
      state.project.sdpwsEdition,
      state.project.asceEdition,
      state.project.buildingCode
    );
    const m = gl.name.match(/\bGRID\s+([A-Z0-9]+)\b/i);
    const tag = m ? m[1].toUpperCase() : gl.name.trim().toUpperCase();
    const sw = [...r.perfWalls.map((w) => w.swCode), ...r.segWalls.map((w) => w.swCode)];
    const uniqueSw = Array.from(new Set(sw)).join('/') || 'NONE';
    const tie = r.holdDown.selectedModel ?? (r.holdDown.notRequired ? 'NO HDUE' : 'EXCEEDS');
    const storyShort = gl.story === 'First Story' ? 'L1' : gl.story === 'Second Story' ? 'L2' : 'L3';
    const intTag = gl.isInterior ? ' [INT]' : '';
    const line = `${storyShort}${intTag}: ${uniqueSw} | ${tie} | AB ${r.holdDown.anchorBoltSize}@${r.holdDown.anchorBoltSpacingFt.toFixed(1)}'`;
    const list = byTag.get(tag) ?? [];
    list.push(line);
    byTag.set(tag, list);
  });

  hSum.items.forEach((h) => {
    const y = totY - h.positionFt;
    const lines = byTag.get(h.label.trim().toUpperCase());
    if (!lines) return;
    lines.forEach((ln, idx) => {
      addText('S-LATERAL-CALLOUT', 1, y + 0.6 + idx * 1.15, `${h.label} ${ln}`, 0.7);
    });
  });

  vSum.items.forEach((v) => {
    const lines = byTag.get(v.label.trim().toUpperCase());
    if (!lines) return;
    lines.forEach((ln, idx) => {
      addText('S-LATERAL-CALLOUT', v.positionFt + 0.6, 1.5 + idx * 1.15, `${v.label} ${ln}`, 0.7);
    });
  });

  push(0, 'ENDSEC');
  push(0, 'EOF');
  return out.join('\n');
}

export function downloadCalloutDxf(state: LateralProjectState): void {
  const slug = (state.project.projectNumber || state.project.name || 'lateral-calcs')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const blob = new Blob([generateCalloutDxf(state)], { type: 'application/dxf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug || 'lateral-calcs'}-callouts.dxf`;
  a.click();
  URL.revokeObjectURL(url);
}
