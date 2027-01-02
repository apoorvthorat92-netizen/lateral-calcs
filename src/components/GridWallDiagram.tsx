import type { GridLineResult, WallHoldDownResult } from '../lib/calculations';
import type { GridLineItem, PerfWallSegment } from '../lib/types';

export type WallHighlightField = 'totalLen' | 'fullLen' | 'minPier' | 'wallH' | 'openH';

interface GridWallDiagramProps {
  gridLine: GridLineItem;
  result: GridLineResult;
  highlightedWallKey?: string | null;
  highlightedField?: WallHighlightField | null;
  onSelectWall?: (wallKey: string) => void;
  onEditWallField?: (wallKey: string, field: WallHighlightField, value: number) => void;
  onFocusField?: (wallKey: string | null, field: WallHighlightField | null) => void;
}

interface DrawableWall {
  key: string;
  label: string;
  wallType: 'PERF' | 'SEG';
  swCode: string;
  totalLenFt: number;
  fullLenFt: number;
  shortestSegFt: number;
  wallHFt: number;
  openHFt: number;
  openLenFt: number;
  segments?: PerfWallSegment[];
  pxW: number;
  pxH: number;
  x: number;
  holdDown: WallHoldDownResult | undefined;
}

export function GridWallDiagram({
  gridLine,
  result,
  highlightedWallKey,
  highlightedField,
  onSelectWall,
  onEditWallField,
  onFocusField,
}: GridWallDiagramProps) {
  const hdByKey = new Map<string, WallHoldDownResult>();
  for (const wh of result.wallHoldDowns) {
    hdByKey.set(wh.wallKey, wh);
  }

  const rawWalls = [
    ...result.perfWalls.map((pw, idx) => {
      const totalLenFt = Math.max(pw.perfLengthFt || 0, 1);
      const wallHFt = Math.max(pw.wallHeightFt || 9, 4);
      const fullLenFt = Math.min(totalLenFt, Math.max(0, pw.fullHeightLengthFt || 0));
      const openHFt = Math.min(wallHFt - 0.5, Math.max(0, pw.openingHeightFt || 0));
      const openLenFt = Math.max(0, totalLenFt - fullLenFt);
      const key = `perf-${pw.id}`;
      return {
        key,
        label: `P${idx + 1}`,
        wallType: 'PERF' as const,
        swCode: pw.swCode,
        totalLenFt,
        fullLenFt,
        shortestSegFt: Math.max(0, pw.shortestSegFt || 0),
        wallHFt,
        openHFt,
        openLenFt,
        segments: pw.segments && pw.segments.length > 0 ? pw.segments : undefined,
        holdDown: hdByKey.get(key),
      };
    }),
    ...result.segWalls.map((sw, idx) => {
      const totalLenFt = Math.max(sw.lengthFt || 0, 1);
      const wallHFt = Math.max(sw.heightFt || 9, 4);
      const key = `seg-${sw.id}`;
      return {
        key,
        label: `S${idx + 1}`,
        wallType: 'SEG' as const,
        swCode: sw.swCode,
        totalLenFt,
        fullLenFt: totalLenFt,
        shortestSegFt: totalLenFt,
        wallHFt,
        openHFt: 0,
        openLenFt: 0,
        holdDown: hdByKey.get(key),
      };
    }),
  ];

  const totalForceVal = Math.round(result.holdDown.totalGridShearLb);
  const perfCount = result.perfWalls.length;
  const segCount = result.segWalls.length;
  const totalLenAll =
    result.perfWalls.reduce((s, w) => s + Math.max(0, w.perfLengthFt), 0) +
    result.segWalls.reduce((s, w) => s + Math.max(0, w.lengthFt), 0);
  const totalFullAll =
    result.perfWalls.reduce(
      (s, w) => s + Math.min(Math.max(0, w.perfLengthFt), Math.max(0, w.fullHeightLengthFt)),
      0
    ) + result.segWalls.reduce((s, w) => s + Math.max(0, w.lengthFt), 0);

  const elevationType =
    result.effectiveMethod === 'MIXED'
      ? 'Combined (Perforated + Segmented)'
      : result.effectiveMethod === 'PERF'
        ? 'Perforated Elevation'
        : result.effectiveMethod === 'SEG'
          ? 'Segmented Elevation'
          : 'Elevation Schematic';

  const padL = 88;
  const padR = 84;
  const padTop = 50;
  const padBot = 74;
  const drawH = 128;
  const H = padTop + drawH + padBot;
  const baseY = padTop + drawH;

  const baseW = 740;
  const gapPx = rawWalls.length > 1 ? 36 : 0;

  // Empty state
  if (rawWalls.length === 0) {
    return (
      <div className="diagram-card" aria-label={`Grid elevation schematic for ${gridLine.name}`}>
        <div className="diagram-head">
          <span className="diagram-title">{gridLine.name}</span>
          <span className="diagram-meta">{gridLine.story} · {elevationType}</span>
        </div>
        <svg viewBox={`0 0 ${baseW} ${H}`} className="grid-svg" role="img">
          <line x1={padL - 10} y1={baseY} x2={baseW - padR + 10} y2={baseY} stroke="#334155" strokeWidth="3" />
          <text x={baseW / 2} y={baseY - 46} fontSize="12" fill="#64748b" textAnchor="middle">
            Add a perforated or segmented shear wall below to see the elevation schematic
          </text>
        </svg>
      </div>
    );
  }

  const maxWallH = Math.max(...rawWalls.map((w) => w.wallHFt), 9);
  const sumLenFt = Math.max(rawWalls.reduce((s, w) => s + w.totalLenFt, 0), 4);
  const targetInnerW = baseW - padL - padR - Math.max(0, rawWalls.length - 1) * gapPx;

  // Scale proportionally, clamping minimum widths so labels & HDUE markers never collide
  const pxPerFt =
    rawWalls.length === 1
      ? Math.min(24, Math.max(12, targetInnerW / sumLenFt))
      : Math.max(12, Math.min(20, targetInnerW / sumLenFt));

  const sized = rawWalls.map((w) => {
    const minW = w.wallType === 'PERF' && w.openLenFt > 0 ? 168 : w.wallType === 'PERF' ? 112 : 96;
    const rawW = w.totalLenFt * pxPerFt;
    const pxW =
      rawWalls.length === 1
        ? Math.min(baseW - padL - padR, Math.max(220, rawW))
        : Math.max(minW, rawW);
    const pxH = Math.min(drawH, Math.max(66, (w.wallHFt / maxWallH) * drawH));
    return { ...w, pxW, pxH };
  });

  const totalWallsPx = sized.reduce((s, w) => s + w.pxW, 0) + Math.max(0, sized.length - 1) * gapPx;
  const W = Math.max(baseW, padL + totalWallsPx + padR);
  let cursorX = (W - totalWallsPx) / 2;

  const drawableWalls: DrawableWall[] = sized.map((w) => {
    const x = cursorX;
    cursorX += w.pxW + gapPx;
    return { ...w, x };
  });

  const firstWall = drawableWalls[0];
  const lastWall = drawableWalls[drawableWalls.length - 1];
  const allSameHeight = drawableWalls.every((w) => Math.abs(w.wallHFt - firstWall.wallHFt) < 0.05);

  const footerParts: string[] = [];
  if (perfCount > 0) footerParts.push(`${perfCount} Perf`);
  if (segCount > 0) footerParts.push(`${segCount} Seg`);
  const countText = `${rawWalls.length} Wall${rawWalls.length === 1 ? '' : 's'}${
    perfCount > 0 && segCount > 0 ? ` (${footerParts.join(' + ')})` : ''
  }`;

  const needsScroll = W > baseW + 20;

  return (
    <div className="diagram-card" aria-label={`Grid elevation schematic for ${gridLine.name}`}>
      <div className="diagram-head">
        <span className="diagram-title">{gridLine.name}</span>
        <span className="diagram-meta">
          {gridLine.story} · {elevationType}
        </span>
      </div>
      <div className={needsScroll ? 'diagram-svg-scroll' : undefined}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="grid-svg"
          style={needsScroll ? { minWidth: `${Math.min(W, 1200)}px` } : undefined}
          role="img"
        >
          <defs>
            <pattern id="wsp-hatch-perf" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#0284c7" strokeWidth="1.2" strokeOpacity="0.34" />
            </pattern>
            <pattern id="wsp-hatch-seg-mix" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#0f766e" strokeWidth="1.2" strokeOpacity="0.34" />
            </pattern>
            <marker id="arrow-head-all" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#0f172a" />
            </marker>
          </defs>

          {/* Lateral Load Arrow */}
          <line
            x1={Math.max(18, firstWall.x - 42)}
            y1={baseY - firstWall.pxH + 6}
            x2={firstWall.x - 6}
            y2={baseY - firstWall.pxH + 6}
            stroke="#0f172a"
            strokeWidth="2.2"
            markerEnd="url(#arrow-head-all)"
          />
          <text
            x={Math.max(14, firstWall.x - 10)}
            y={baseY - firstWall.pxH - 5}
            fontSize="10.2"
            fontWeight="700"
            fill="#0f172a"
            textAnchor="end"
          >
            V = {totalForceVal.toLocaleString()} lb
          </text>

          {/* Shared Foundation Line */}
          <line
            x1={firstWall.x - 16}
            y1={baseY}
            x2={lastWall.x + lastWall.pxW + 16}
            y2={baseY}
            stroke="#334155"
            strokeWidth="3"
          />

          {/* Draw every perforated & segmented wall */}
          {drawableWalls.map((wall) => {
            const topY = baseY - wall.pxH;
            const hd = wall.holdDown;
            const notReq = hd?.notRequired ?? true;
            const selectedModel = hd?.selectedModel ?? null;
            const tieLabel = notReq
              ? 'None'
              : selectedModel ?? (gridLine.tieType === 'Hold Down' ? 'HDUE?' : 'MST?');
            const tieColor = notReq ? '#64748b' : selectedModel ? '#ea580c' : '#b42318';

            const badgeColor = wall.wallType === 'PERF' ? '#0369a1' : '#0f766e';
            const badgeBg = wall.wallType === 'PERF' ? '#e0f2fe' : '#ccfbf1';

            // Top tag pill
            const tagText = allSameHeight
              ? `${wall.label} · ${wall.swCode}`
              : `${wall.label} · ${wall.swCode} · ${wall.wallHFt.toFixed(1)}′`;
            const pillW = Math.min(wall.pxW, Math.max(66, tagText.length * 6.4 + 12));

            // Tie label placement: inward-anchored under each end for wide walls, centered for narrow walls
            const showDualTieLabels = wall.pxW >= 165;

            const isWallActive = highlightedWallKey === wall.key;
            const activeF = isWallActive ? highlightedField : null;
            const Y_FILL = '#fde047';
            const Y_TINT = 'rgba(250, 204, 21, 0.42)';
            const Y_STROKE = '#ca8a04';
            const Y_INK = '#0f172a';

            if (wall.wallType === 'PERF') {
              const leftLen = wall.openLenFt > 0 ? wall.fullLenFt / 2 : wall.fullLenFt;
              const leftW = (leftLen / wall.totalLenFt) * wall.pxW;
              const openW = (wall.openLenFt / wall.totalLenFt) * wall.pxW;
              const openPxH = (wall.openHFt / wall.wallHFt) * wall.pxH;
              const rightX = wall.x + leftW + openW;
              const rightW = Math.max(0, wall.x + wall.pxW - rightX);

              const hiTotal = activeF === 'totalLen';
              const hiFull = activeF === 'fullLen';
              const hiMinPier = activeF === 'minPier';
              const hiWallH = activeF === 'wallH';
              const hiOpenH = activeF === 'openH';

              const lenDimLabel = `${wall.totalLenFt.toFixed(1)}′ (${wall.fullLenFt.toFixed(1)}′ full)`;
              const lenPillW = Math.max(78, lenDimLabel.length * 5.8 + 14);
              const openDimLabel =
                openW >= 78
                  ? `${wall.openLenFt.toFixed(1)}′ × ${wall.openHFt.toFixed(1)}′`
                  : `H=${wall.openHFt.toFixed(1)}′`;
              const openPillW = Math.max(46, openDimLabel.length * 5.8 + 12);

              return (
                <g
                  key={wall.key}
                  style={onSelectWall ? { cursor: 'pointer' } : undefined}
                  onClick={() => onSelectWall?.(wall.key)}
                >
                  {isWallActive && (
                    <rect
                      x={wall.x - 5}
                      y={topY - 26}
                      width={wall.pxW + 10}
                      height={wall.pxH + 34}
                      rx="6"
                      fill={activeF ? 'rgba(250, 204, 21, 0.08)' : 'rgba(2, 132, 199, 0.08)'}
                      stroke={activeF ? '#eab308' : '#0284c7'}
                      strokeWidth="2"
                    />
                  )}
                  {/* Top Wall Tag */}
                  <rect
                    x={wall.x + wall.pxW / 2 - pillW / 2}
                    y={topY - 22}
                    width={pillW}
                    height={16}
                    rx="3"
                    fill={badgeBg}
                    stroke={badgeColor}
                    strokeWidth="0.9"
                  />
                  <text
                    x={wall.x + wall.pxW / 2}
                    y={topY - 10.5}
                    fontSize="9.2"
                    fontWeight="700"
                    fill={badgeColor}
                    textAnchor="middle"
                  >
                    {tagText}
                  </text>

                  {/* Outer Wall Frame */}
                  <rect
                    x={wall.x}
                    y={topY}
                    width={wall.pxW}
                    height={wall.pxH}
                    fill="#f8fafc"
                    stroke={hiWallH || hiTotal ? Y_STROKE : '#0f172a'}
                    strokeWidth={hiWallH || hiTotal ? 2.6 : 1.9}
                  />

                  {wall.segments && wall.segments.length > 0 ? (() => {
                    const segSum = Math.max(
                      wall.segments.reduce((s, seg) => s + Math.max(0, seg.lengthFt || 0), 0),
                      1
                    );
                    const minPierLen = Math.min(
                      ...wall.segments
                        .filter((s) => s.kind === 'pier' && s.lengthFt > 0)
                        .map((s) => s.lengthFt),
                      Infinity
                    );
                    let sx = wall.x;
                    return wall.segments.map((seg) => {
                      const len = Math.max(0, seg.lengthFt || 0);
                      const sw = (len / segSum) * wall.pxW;
                      const segX = sx;
                      sx += sw;
                      if (sw < 0.5) return null;

                      if (seg.kind === 'pier') {
                        const isMinPier =
                          Number.isFinite(minPierLen) && Math.abs(len - minPierLen) < 0.001;
                        const highlightPier = hiFull || (hiMinPier && isMinPier);
                        return (
                          <g key={seg.id}>
                            <rect
                              x={segX}
                              y={topY}
                              width={sw}
                              height={wall.pxH}
                              fill={highlightPier ? Y_TINT : 'url(#wsp-hatch-perf)'}
                              stroke={highlightPier ? Y_STROKE : '#0284c7'}
                              strokeWidth={highlightPier ? 2.4 : 1.1}
                            />
                            {sw >= 26 && (
                              <>
                                <text
                                  x={segX + sw / 2}
                                  y={topY + wall.pxH / 2 - 2}
                                  fontSize="8.8"
                                  fontWeight="700"
                                  fill={highlightPier ? Y_INK : '#0c4a6e'}
                                  textAnchor="middle"
                                >
                                  {wall.swCode}
                                </text>
                                <text
                                  x={segX + sw / 2}
                                  y={topY + wall.pxH / 2 + 9.5}
                                  fontSize="8.2"
                                  fontWeight={highlightPier ? 800 : 600}
                                  fill={highlightPier ? Y_INK : '#334155'}
                                  textAnchor="middle"
                                >
                                  {len.toFixed(1)}′
                                </text>
                              </>
                            )}
                          </g>
                        );
                      }

                      // Opening segment
                      const oH = Math.min(wall.wallHFt - 0.5, Math.max(0.5, seg.openingHeightFt || wall.openHFt || 6));
                      const oPxH = (oH / wall.wallHFt) * wall.pxH;
                      return (
                        <g key={seg.id}>
                          <rect
                            x={segX}
                            y={baseY - oPxH}
                            width={sw}
                            height={oPxH}
                            fill={hiOpenH ? Y_TINT : '#ffffff'}
                            stroke={hiOpenH ? Y_STROKE : '#64748b'}
                            strokeWidth={hiOpenH ? 2.4 : 1.3}
                            strokeDasharray={hiOpenH ? undefined : '4 3'}
                          />
                          <line
                            x1={segX}
                            y1={baseY - oPxH}
                            x2={segX + sw}
                            y2={baseY}
                            stroke={hiOpenH ? Y_STROKE : '#cbd5e1'}
                            strokeWidth="0.9"
                            strokeOpacity={hiOpenH ? 0.55 : 1}
                          />
                          <line
                            x1={segX + sw}
                            y1={baseY - oPxH}
                            x2={segX}
                            y2={baseY}
                            stroke={hiOpenH ? Y_STROKE : '#cbd5e1'}
                            strokeWidth="0.9"
                            strokeOpacity={hiOpenH ? 0.55 : 1}
                          />
                          {sw >= 42 && (
                            <text
                              x={segX + sw / 2}
                              y={baseY - oPxH / 2 + 3.2}
                              fontSize="8"
                              fontWeight={hiOpenH ? 800 : 600}
                              fill={hiOpenH ? Y_INK : '#475569'}
                              textAnchor="middle"
                            >
                              {len.toFixed(1)}′×{oH.toFixed(1)}′
                            </text>
                          )}
                        </g>
                      );
                    });
                  })() : (
                  <>
                  {/* Left Pier */}
                  {leftW > 0.5 && (
                    <>
                      <rect
                        x={wall.x}
                        y={topY}
                        width={leftW}
                        height={wall.pxH}
                        fill={hiFull || hiMinPier ? Y_TINT : 'url(#wsp-hatch-perf)'}
                        stroke={hiFull || hiMinPier ? Y_STROKE : '#0284c7'}
                        strokeWidth={hiFull || hiMinPier ? 2.4 : 1.1}
                      />
                      {hiMinPier ? (
                        <>
                          <rect
                            x={wall.x + leftW / 2 - Math.min(leftW - 4, 48) / 2}
                            y={topY + wall.pxH / 2 - 9}
                            width={Math.max(26, Math.min(leftW - 4, 48))}
                            height={18}
                            rx="4"
                            fill={Y_FILL}
                            stroke={Y_STROKE}
                            strokeWidth="1.2"
                          />
                          <text
                            x={wall.x + leftW / 2}
                            y={topY + wall.pxH / 2 + 3.5}
                            fontSize="9"
                            fontWeight="800"
                            fill={Y_INK}
                            textAnchor="middle"
                          >
                            {wall.shortestSegFt.toFixed(1)}′
                          </text>
                        </>
                      ) : (
                        leftW >= 28 && (
                          <text
                            x={wall.x + leftW / 2}
                            y={topY + wall.pxH / 2 + 3.5}
                            fontSize="9.5"
                            fontWeight="700"
                            fill={hiFull ? Y_INK : '#0c4a6e'}
                            textAnchor="middle"
                          >
                            {wall.swCode}
                          </text>
                        )
                      )}
                    </>
                  )}

                  {/* Opening Cutout */}
                  {openW > 1 && openPxH > 1 && (
                    <>
                      <rect
                        x={wall.x + leftW}
                        y={baseY - openPxH}
                        width={openW}
                        height={openPxH}
                        fill={hiOpenH ? Y_TINT : '#ffffff'}
                        stroke={hiOpenH ? Y_STROKE : '#64748b'}
                        strokeWidth={hiOpenH ? 2.4 : 1.3}
                        strokeDasharray={hiOpenH ? undefined : '4 3'}
                      />
                      <line
                        x1={wall.x + leftW}
                        y1={baseY - openPxH}
                        x2={wall.x + leftW + openW}
                        y2={baseY}
                        stroke={hiOpenH ? Y_STROKE : '#cbd5e1'}
                        strokeWidth="0.9"
                        strokeOpacity={hiOpenH ? 0.55 : 1}
                      />
                      <line
                        x1={wall.x + leftW + openW}
                        y1={baseY - openPxH}
                        x2={wall.x + leftW}
                        y2={baseY}
                        stroke={hiOpenH ? Y_STROKE : '#cbd5e1'}
                        strokeWidth="0.9"
                        strokeOpacity={hiOpenH ? 0.55 : 1}
                      />
                      {onEditWallField && openW >= 46 ? (
                        <g onClick={(e) => e.stopPropagation()}>
                          <foreignObject
                            x={wall.x + leftW + openW / 2 - (openW >= 88 ? 44 : 24)}
                            y={baseY - openPxH / 2 - 11}
                            width={openW >= 88 ? 88 : 48}
                            height="22"
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2, height: '100%', fontFamily: 'var(--font-mono)', fontSize: 9.5, color: '#334155', fontWeight: 600 }}>
                              {openW >= 88 && <span>{wall.openLenFt.toFixed(0)}′×</span>}
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                aria-label={`${wall.label} opening height (ft)`}
                                title="Opening H (ft)"
                                className={`plan-inline-input ${hiOpenH ? 'active' : ''}`}
                                style={{ width: 42, height: 20, fontSize: 10 }}
                                value={wall.openHFt}
                                onFocus={() => onFocusField?.(wall.key, 'openH')}
                                onBlur={() => onFocusField?.(null, null)}
                                onChange={(e) => onEditWallField(wall.key, 'openH', Math.max(0, Number(e.target.value) || 0))}
                              />
                            </div>
                          </foreignObject>
                        </g>
                      ) : (
                        <>
                          {hiOpenH && (
                            <rect
                              x={wall.x + leftW + openW / 2 - openPillW / 2}
                              y={baseY - openPxH / 2 - 9}
                              width={openPillW}
                              height={18}
                              rx="4"
                              fill={Y_FILL}
                              stroke={Y_STROKE}
                              strokeWidth="1.2"
                            />
                          )}
                          {openW >= 78 && (
                            <text
                              x={wall.x + leftW + openW / 2}
                              y={baseY - openPxH / 2 + 3.5}
                              fontSize="9.2"
                              fontWeight={hiOpenH ? 800 : 600}
                              fill={hiOpenH ? Y_INK : '#475569'}
                              textAnchor="middle"
                            >
                              {wall.openLenFt.toFixed(1)}′ × {wall.openHFt.toFixed(1)}′
                            </text>
                          )}
                          {openW >= 38 && openW < 78 && (
                            <text
                              x={wall.x + leftW + openW / 2}
                              y={baseY - openPxH / 2 + 3.5}
                              fontSize="8.2"
                              fontWeight={hiOpenH ? 800 : 600}
                              fill={hiOpenH ? Y_INK : '#475569'}
                              textAnchor="middle"
                            >
                              {hiOpenH ? `H=${wall.openHFt.toFixed(1)}′` : 'Open'}
                            </text>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {/* Right Pier */}
                  {rightW > 0.5 && (
                    <>
                      <rect
                        x={rightX}
                        y={topY}
                        width={rightW}
                        height={wall.pxH}
                        fill={hiFull ? Y_TINT : 'url(#wsp-hatch-perf)'}
                        stroke={hiFull ? Y_STROKE : '#0284c7'}
                        strokeWidth={hiFull ? 2.4 : 1.1}
                      />
                      {rightW >= 28 && (
                        <text
                          x={rightX + rightW / 2}
                          y={topY + wall.pxH / 2 + 3.5}
                          fontSize="9.5"
                          fontWeight="700"
                          fill={hiFull ? Y_INK : '#0c4a6e'}
                          textAnchor="middle"
                        >
                          {wall.swCode}
                        </text>
                      )}
                    </>
                  )}
                  </>
                  )}

                  {/* Dedicated Bright Yellow Height Highlight when Wall H is focused */}
                  {hiWallH && (
                    <g>
                      <line x1={wall.x + wall.pxW + 10} y1={topY} x2={wall.x + wall.pxW + 10} y2={baseY} stroke={Y_STROKE} strokeWidth="2.4" />
                      <line x1={wall.x + wall.pxW + 5} y1={topY} x2={wall.x + wall.pxW + 15} y2={topY} stroke={Y_STROKE} strokeWidth="2.2" />
                      <line x1={wall.x + wall.pxW + 5} y1={baseY} x2={wall.x + wall.pxW + 15} y2={baseY} stroke={Y_STROKE} strokeWidth="2.2" />
                      <rect x={wall.x + wall.pxW + 14} y={topY + wall.pxH / 2 - 9} width={36} height={18} rx="4" fill={Y_FILL} stroke={Y_STROKE} strokeWidth="1.2" />
                      <text x={wall.x + wall.pxW + 32} y={topY + wall.pxH / 2 + 3.5} fontSize="9.2" fontWeight="800" fill={Y_INK} textAnchor="middle">
                        {wall.wallHFt.toFixed(1)}′
                      </text>
                    </g>
                  )}

                  {/* Orange HDUE / Strap Tie Posts */}
                  <rect x={wall.x + 2} y={baseY - 15} width="6.5" height="15" fill={tieColor} rx="1" />
                  <rect x={wall.x + wall.pxW - 8.5} y={baseY - 15} width="6.5" height="15" fill={tieColor} rx="1" />
                  {showDualTieLabels ? (
                    <>
                      <text x={wall.x + 2} y={baseY + 14} fontSize="8.8" fontWeight="700" fill={tieColor} textAnchor="start">
                        {tieLabel}
                      </text>
                      <text x={wall.x + wall.pxW - 2} y={baseY + 14} fontSize="8.8" fontWeight="700" fill={tieColor} textAnchor="end">
                        {tieLabel}
                      </text>
                    </>
                  ) : (
                    <text x={wall.x + wall.pxW / 2} y={baseY + 14} fontSize="8.8" fontWeight="700" fill={tieColor} textAnchor="middle">
                      {tieLabel}
                    </text>
                  )}

                  {/* Per-wall Length Dimension */}
                  <line
                    x1={wall.x}
                    y1={baseY + 28}
                    x2={wall.x + wall.pxW}
                    y2={baseY + 28}
                    stroke={hiTotal || hiFull ? Y_STROKE : '#64748b'}
                    strokeWidth={hiTotal || hiFull ? 2.6 : 1}
                  />
                  <line
                    x1={wall.x}
                    y1={baseY + 24}
                    x2={wall.x}
                    y2={baseY + 32}
                    stroke={hiTotal || hiFull ? Y_STROKE : '#64748b'}
                    strokeWidth={hiTotal || hiFull ? 2.2 : 1}
                  />
                  <line
                    x1={wall.x + wall.pxW}
                    y1={baseY + 24}
                    x2={wall.x + wall.pxW}
                    y2={baseY + 32}
                    stroke={hiTotal || hiFull ? Y_STROKE : '#64748b'}
                    strokeWidth={hiTotal || hiFull ? 2.2 : 1}
                  />
                  {onEditWallField ? (
                    <g onClick={(e) => e.stopPropagation()}>
                      <foreignObject
                        x={wall.x + wall.pxW / 2 - 74}
                        y={baseY + 32}
                        width="148"
                        height="24"
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%', fontFamily: 'var(--font-mono)', fontSize: 10, color: '#475569' }}>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            aria-label={`${wall.label} total length (ft)`}
                            title="Total Len (ft)"
                            className={`plan-inline-input ${hiTotal ? 'active' : ''}`}
                            style={{ width: 46, height: 22, fontSize: 10.5 }}
                            value={wall.totalLenFt}
                            onFocus={() => onFocusField?.(wall.key, 'totalLen')}
                            onBlur={() => onFocusField?.(null, null)}
                            onChange={(e) => onEditWallField(wall.key, 'totalLen', Math.max(0, Number(e.target.value) || 0))}
                          />
                          <span>(</span>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            aria-label={`${wall.label} full-height length (ft)`}
                            title="Full-Ht Len (ft)"
                            className={`plan-inline-input ${hiFull ? 'active' : ''}`}
                            style={{ width: 44, height: 22, fontSize: 10.5 }}
                            value={wall.fullLenFt}
                            onFocus={() => onFocusField?.(wall.key, 'fullLen')}
                            onBlur={() => onFocusField?.(null, null)}
                            onChange={(e) => onEditWallField(wall.key, 'fullLen', Math.max(0, Number(e.target.value) || 0))}
                          />
                          <span>f)</span>
                        </div>
                      </foreignObject>
                    </g>
                  ) : (
                    <>
                      {(hiTotal || hiFull) && (
                        <rect
                          x={wall.x + wall.pxW / 2 - lenPillW / 2}
                          y={baseY + 28.5}
                          width={lenPillW}
                          height={16}
                          rx="4"
                          fill={Y_FILL}
                          stroke={Y_STROKE}
                          strokeWidth="1.2"
                        />
                      )}
                      <text
                        x={wall.x + wall.pxW / 2}
                        y={baseY + 40}
                        fontSize="9.2"
                        fontWeight={hiTotal || hiFull ? 800 : 600}
                        fill={hiTotal || hiFull ? Y_INK : '#334155'}
                        textAnchor="middle"
                      >
                        {lenDimLabel}
                      </text>
                    </>
                  )}
                </g>
              );
            }

            // Segmented wall
            const hiSegTotal = activeF === 'totalLen';
            const hiSegH = activeF === 'wallH';
            const segLenLabel = `${wall.totalLenFt.toFixed(1)}′`;
            const segPillW = Math.max(40, segLenLabel.length * 6.2 + 14);
            return (
              <g
                key={wall.key}
                style={onSelectWall ? { cursor: 'pointer' } : undefined}
                onClick={() => onSelectWall?.(wall.key)}
              >
                {isWallActive && (
                  <rect
                    x={wall.x - 5}
                    y={topY - 26}
                    width={wall.pxW + 10}
                    height={wall.pxH + 34}
                    rx="6"
                    fill={activeF ? 'rgba(250, 204, 21, 0.08)' : 'rgba(2, 132, 199, 0.08)'}
                    stroke={activeF ? '#eab308' : '#0284c7'}
                    strokeWidth="2"
                  />
                )}
                {/* Top Wall Tag */}
                <rect
                  x={wall.x + wall.pxW / 2 - pillW / 2}
                  y={topY - 22}
                  width={pillW}
                  height={16}
                  rx="3"
                  fill={badgeBg}
                  stroke={badgeColor}
                  strokeWidth="0.9"
                />
                <text
                  x={wall.x + wall.pxW / 2}
                  y={topY - 10.5}
                  fontSize="9.2"
                  fontWeight="700"
                  fill={badgeColor}
                  textAnchor="middle"
                >
                  {tagText}
                </text>

                <rect
                  x={wall.x}
                  y={topY}
                  width={wall.pxW}
                  height={wall.pxH}
                  fill={hiSegTotal || hiSegH ? Y_TINT : 'url(#wsp-hatch-seg-mix)'}
                  stroke={hiSegTotal || hiSegH ? Y_STROKE : '#0f172a'}
                  strokeWidth={hiSegTotal || hiSegH ? 2.5 : 1.9}
                />
                <text
                  x={wall.x + wall.pxW / 2}
                  y={topY + wall.pxH / 2 - 2}
                  fontSize="10"
                  fontWeight="700"
                  fill={hiSegTotal || hiSegH ? Y_INK : '#134e4a'}
                  textAnchor="middle"
                >
                  {wall.swCode}
                </text>
                <text
                  x={wall.x + wall.pxW / 2}
                  y={topY + wall.pxH / 2 + 11}
                  fontSize="8.8"
                  fontWeight={hiSegTotal || hiSegH ? 800 : 600}
                  fill={hiSegTotal || hiSegH ? Y_INK : '#334155'}
                  textAnchor="middle"
                >
                  {wall.totalLenFt.toFixed(1)}′ × {wall.wallHFt.toFixed(1)}′
                </text>

                {/* Dedicated Bright Yellow Height Highlight when Height is focused */}
                {hiSegH && (
                  <g>
                    <line x1={wall.x + wall.pxW + 10} y1={topY} x2={wall.x + wall.pxW + 10} y2={baseY} stroke={Y_STROKE} strokeWidth="2.4" />
                    <line x1={wall.x + wall.pxW + 5} y1={topY} x2={wall.x + wall.pxW + 15} y2={topY} stroke={Y_STROKE} strokeWidth="2.2" />
                    <line x1={wall.x + wall.pxW + 5} y1={baseY} x2={wall.x + wall.pxW + 15} y2={baseY} stroke={Y_STROKE} strokeWidth="2.2" />
                    <rect x={wall.x + wall.pxW + 14} y={topY + wall.pxH / 2 - 9} width={36} height={18} rx="4" fill={Y_FILL} stroke={Y_STROKE} strokeWidth="1.2" />
                    <text x={wall.x + wall.pxW + 32} y={topY + wall.pxH / 2 + 3.5} fontSize="9.2" fontWeight="800" fill={Y_INK} textAnchor="middle">
                      {wall.wallHFt.toFixed(1)}′
                    </text>
                  </g>
                )}

                {/* Orange HDUE / Strap Tie Posts */}
                <rect x={wall.x + 2} y={baseY - 15} width="6.5" height="15" fill={tieColor} rx="1" />
                <rect x={wall.x + wall.pxW - 8.5} y={baseY - 15} width="6.5" height="15" fill={tieColor} rx="1" />
                {showDualTieLabels ? (
                  <>
                    <text x={wall.x + 2} y={baseY + 14} fontSize="8.8" fontWeight="700" fill={tieColor} textAnchor="start">
                      {tieLabel}
                    </text>
                    <text x={wall.x + wall.pxW - 2} y={baseY + 14} fontSize="8.8" fontWeight="700" fill={tieColor} textAnchor="end">
                      {tieLabel}
                    </text>
                  </>
                ) : (
                  <text x={wall.x + wall.pxW / 2} y={baseY + 14} fontSize="8.8" fontWeight="700" fill={tieColor} textAnchor="middle">
                    {tieLabel}
                  </text>
                )}

                {/* Per-wall Length Dimension */}
                <line
                  x1={wall.x}
                  y1={baseY + 28}
                  x2={wall.x + wall.pxW}
                  y2={baseY + 28}
                  stroke={hiSegTotal ? Y_STROKE : '#64748b'}
                  strokeWidth={hiSegTotal ? 2.6 : 1}
                />
                <line
                  x1={wall.x}
                  y1={baseY + 24}
                  x2={wall.x}
                  y2={baseY + 32}
                  stroke={hiSegTotal ? Y_STROKE : '#64748b'}
                  strokeWidth={hiSegTotal ? 2.2 : 1}
                />
                <line
                  x1={wall.x + wall.pxW}
                  y1={baseY + 24}
                  x2={wall.x + wall.pxW}
                  y2={baseY + 32}
                  stroke={hiSegTotal ? Y_STROKE : '#64748b'}
                  strokeWidth={hiSegTotal ? 2.2 : 1}
                />
                {onEditWallField ? (
                  <g onClick={(e) => e.stopPropagation()}>
                    <foreignObject
                      x={wall.x + wall.pxW / 2 - 28}
                      y={baseY + 32}
                      width="56"
                      height="24"
                    >
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        aria-label={`${wall.label} length (ft)`}
                        title="Length (ft)"
                        className={`plan-inline-input ${hiSegTotal ? 'active' : ''}`}
                        style={{ width: 52, height: 22, fontSize: 10.5 }}
                        value={wall.totalLenFt}
                        onFocus={() => onFocusField?.(wall.key, 'totalLen')}
                        onBlur={() => onFocusField?.(null, null)}
                        onChange={(e) => onEditWallField(wall.key, 'totalLen', Math.max(0, Number(e.target.value) || 0))}
                      />
                    </foreignObject>
                  </g>
                ) : (
                  <>
                    {hiSegTotal && (
                      <rect
                        x={wall.x + wall.pxW / 2 - segPillW / 2}
                        y={baseY + 28.5}
                        width={segPillW}
                        height={16}
                        rx="4"
                        fill={Y_FILL}
                        stroke={Y_STROKE}
                        strokeWidth="1.2"
                      />
                    )}
                    <text
                      x={wall.x + wall.pxW / 2}
                      y={baseY + 40}
                      fontSize="9.2"
                      fontWeight={hiSegTotal ? 800 : 600}
                      fill={hiSegTotal ? Y_INK : '#334155'}
                      textAnchor="middle"
                    >
                      {segLenLabel}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {/* Overall Height Dimension on Right when all walls match */}
          {allSameHeight && (
            <>
              <line
                x1={lastWall.x + lastWall.pxW + 22}
                y1={baseY - lastWall.pxH}
                x2={lastWall.x + lastWall.pxW + 22}
                y2={baseY}
                stroke="#475569"
                strokeWidth="1.2"
              />
              <line
                x1={lastWall.x + lastWall.pxW + 17}
                y1={baseY - lastWall.pxH}
                x2={lastWall.x + lastWall.pxW + 27}
                y2={baseY - lastWall.pxH}
                stroke="#475569"
                strokeWidth="1.2"
              />
              <line
                x1={lastWall.x + lastWall.pxW + 17}
                y1={baseY}
                x2={lastWall.x + lastWall.pxW + 27}
                y2={baseY}
                stroke="#475569"
                strokeWidth="1.2"
              />
              {onEditWallField ? (
                <g onClick={(e) => e.stopPropagation()}>
                  <foreignObject
                    x={lastWall.x + lastWall.pxW + 28}
                    y={baseY - lastWall.pxH / 2 - 12}
                    width="52"
                    height="24"
                  >
                    <input
                      type="number"
                      step="0.5"
                      min="4"
                      aria-label="Wall height (ft)"
                      title="Wall Height (ft) — applies to all matching walls on this grid"
                      className={`plan-inline-input ${highlightedField === 'wallH' ? 'active' : ''}`}
                      style={{ width: 48, height: 22, fontSize: 10.5 }}
                      value={lastWall.wallHFt}
                      onFocus={() => onFocusField?.(lastWall.key, 'wallH')}
                      onBlur={() => onFocusField?.(null, null)}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        drawableWalls.forEach((dw) => onEditWallField(dw.key, 'wallH', val));
                      }}
                    />
                  </foreignObject>
                </g>
              ) : (
                <text
                  x={lastWall.x + lastWall.pxW + 31}
                  y={baseY - lastWall.pxH / 2 + 4}
                  fontSize="10.2"
                  fontWeight="600"
                  fill="#334155"
                >
                  {lastWall.wallHFt.toFixed(1)}′
                </text>
              )}
            </>
          )}

          {/* Footer Summary */}
          <text x={W / 2} y={H - 5} fontSize="10" fontWeight="600" fill="#475569" textAnchor="middle">
            {countText} · Total Length: {totalLenAll.toFixed(1)} ft
            {perfCount > 0 ? ` (Full-height: ${totalFullAll.toFixed(1)} ft)` : ''}
          </text>
        </svg>
      </div>
    </div>
  );
}
