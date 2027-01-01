import type { GridLineResult } from '../lib/calculations';
import type { GridLineItem } from '../lib/types';

interface GridWallDiagramProps {
  gridLine: GridLineItem;
  result: GridLineResult;
}

export function GridWallDiagram({ gridLine, result }: GridWallDiagramProps) {
  const W = 720;
  const H = 210;
  const padL = 62;
  const padR = 62;
  const padTop = 44;
  const padBot = 52;
  const drawW = W - padL - padR;
  const drawH = H - padTop - padBot;

  const tieLabel = result.holdDown.notRequired
    ? 'None'
    : result.holdDown.selectedModel ?? (gridLine.tieType === 'Hold Down' ? 'HDUE?' : 'MST?');
  const tieColor = result.holdDown.notRequired
    ? '#64748b'
    : result.holdDown.selectedModel
      ? '#0284c7'
      : '#b42318';

  const forceVal = Math.round(
    gridLine.overturningSource === 'Seismic'
      ? result.seismicForceLb
      : gridLine.overturningSource === 'Wind'
        ? result.windForceLb
        : Math.max(result.windForceLb, result.seismicForceLb)
  );

  // Render Perforated Elevation Mimic
  if (gridLine.method === 'PERF') {
    const pw = result.perfWalls[0];
    const totalLen = Math.max(pw?.perfLengthFt || 20, 4);
    const wallH = Math.max(pw?.wallHeightFt || 9, 4);
    const fullLen = Math.min(totalLen, Math.max(0, pw?.fullHeightLengthFt || 0));
    const openH = Math.min(wallH - 0.5, Math.max(0, pw?.openingHeightFt || 0));
    const openLen = Math.max(0, totalLen - fullLen);

    const scaleX = drawW / totalLen;
    const scaleY = drawH / wallH;
    const scale = Math.min(scaleX, scaleY * 1.6);
    const wallPxW = Math.min(drawW, Math.max(180, totalLen * scale));
    const wallPxH = Math.min(drawH, Math.max(68, wallH * (drawH / Math.max(wallH, 10))));
    const startX = (W - wallPxW) / 2;
    const baseY = padTop + drawH;
    const topY = baseY - wallPxH;

    // Split full-height sheathing evenly onto left and right end piers around a centered opening
    const leftLen = openLen > 0 ? fullLen / 2 : fullLen;
    const leftW = (leftLen / totalLen) * wallPxW;
    const openW = (openLen / totalLen) * wallPxW;
    const openPxH = (openH / wallH) * wallPxH;
    const rightX = startX + leftW + openW;
    const rightW = Math.max(0, startX + wallPxW - rightX);

    return (
      <div className="diagram-card" aria-label={`Grid elevation schematic for ${gridLine.name}`}>
        <div className="diagram-head">
          <span className="diagram-title">{gridLine.name}</span>
          <span className="diagram-meta">
            {gridLine.story} · Perforated Elevation Schematic
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="grid-svg" role="img">
          <defs>
            <pattern id="wsp-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#0284c7" strokeWidth="1.2" strokeOpacity="0.32" />
            </pattern>
            <marker id="arrow-head" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" fill="#0f172a" />
            </marker>
          </defs>

          {/* Lateral Load Arrow */}
          <line
            x1={startX - 38}
            y1={topY + 4}
            x2={startX - 6}
            y2={topY + 4}
            stroke="#0f172a"
            strokeWidth="2.2"
            markerEnd="url(#arrow-head)"
          />
          <text x={startX - 42} y={topY - 3} fontSize="10.5" fontWeight="700" fill="#0f172a" textAnchor="end">
            V = {forceVal.toLocaleString()} lb
          </text>

          {/* Foundation Line */}
          <line
            x1={startX - 18}
            y1={baseY}
            x2={startX + wallPxW + 18}
            y2={baseY}
            stroke="#334155"
            strokeWidth="3"
          />

          {/* Wall Outer Frame (header / sill sheathing zone) */}
          <rect
            x={startX}
            y={topY}
            width={wallPxW}
            height={wallPxH}
            fill="#f8fafc"
            stroke="#0f172a"
            strokeWidth="2"
          />

          {/* Full-height Sheathed Left Pier */}
          {leftW > 0 && (
            <>
              <rect x={startX} y={topY} width={leftW} height={wallPxH} fill="url(#wsp-hatch)" stroke="#0284c7" strokeWidth="1.2" />
              <text x={startX + leftW / 2} y={topY + wallPxH / 2 + 4} fontSize="10" fontWeight="700" fill="#0c4a6e" textAnchor="middle">
                {pw?.swCode ?? 'SW'}
              </text>
            </>
          )}

          {/* Opening Cutout */}
          {openW > 1 && openPxH > 1 && (
            <>
              <rect
                x={startX + leftW}
                y={baseY - openPxH}
                width={openW}
                height={openPxH}
                fill="#ffffff"
                stroke="#64748b"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <line
                x1={startX + leftW}
                y1={baseY - openPxH}
                x2={startX + leftW + openW}
                y2={baseY}
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <line
                x1={startX + leftW + openW}
                y1={baseY - openPxH}
                x2={startX + leftW}
                y2={baseY}
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <text
                x={startX + leftW + openW / 2}
                y={baseY - openPxH / 2 + 4}
                fontSize="10"
                fontWeight="600"
                fill="#475569"
                textAnchor="middle"
              >
                Opening {openLen.toFixed(1)}′ × {openH.toFixed(1)}′
              </text>
            </>
          )}

          {/* Full-height Sheathed Right Pier */}
          {rightW > 0 && (
            <>
              <rect x={rightX} y={topY} width={rightW} height={wallPxH} fill="url(#wsp-hatch)" stroke="#0284c7" strokeWidth="1.2" />
              <text x={rightX + rightW / 2} y={topY + wallPxH / 2 + 4} fontSize="10" fontWeight="700" fill="#0c4a6e" textAnchor="middle">
                {pw?.swCode ?? 'SW'}
              </text>
            </>
          )}

          {/* End Post HDUE / Strap Tie Icons */}
          <rect x={startX + 2} y={baseY - 16} width="7" height="16" fill={tieColor} rx="1" />
          <rect x={startX + wallPxW - 9} y={baseY - 16} width="7" height="16" fill={tieColor} rx="1" />
          <text x={startX + 5} y={baseY + 15} fontSize="9.5" fontWeight="700" fill={tieColor} textAnchor="middle">
            {tieLabel}
          </text>
          <text x={startX + wallPxW - 5} y={baseY + 15} fontSize="9.5" fontWeight="700" fill={tieColor} textAnchor="middle">
            {tieLabel}
          </text>

          {/* Total Length Dimension */}
          <line x1={startX} y1={baseY + 30} x2={startX + wallPxW} y2={baseY + 30} stroke="#475569" strokeWidth="1.2" />
          <line x1={startX} y1={baseY + 25} x2={startX} y2={baseY + 35} stroke="#475569" strokeWidth="1.2" />
          <line x1={startX + wallPxW} y1={baseY + 25} x2={startX + wallPxW} y2={baseY + 35} stroke="#475569" strokeWidth="1.2" />
          <text x={startX + wallPxW / 2} y={baseY + 43} fontSize="10.5" fontWeight="600" fill="#334155" textAnchor="middle">
            Total Length: {totalLen.toFixed(1)} ft (Full-height: {fullLen.toFixed(1)} ft)
          </text>

          {/* Height Dimension */}
          <line x1={startX + wallPxW + 24} y1={topY} x2={startX + wallPxW + 24} y2={baseY} stroke="#475569" strokeWidth="1.2" />
          <line x1={startX + wallPxW + 19} y1={topY} x2={startX + wallPxW + 29} y2={topY} stroke="#475569" strokeWidth="1.2" />
          <line x1={startX + wallPxW + 19} y1={baseY} x2={startX + wallPxW + 29} y2={baseY} stroke="#475569" strokeWidth="1.2" />
          <text x={startX + wallPxW + 32} y={topY + wallPxH / 2 + 4} fontSize="10.5" fontWeight="600" fill="#334155">
            {wallH.toFixed(1)}′
          </text>
        </svg>
      </div>
    );
  }

  // Render Segmented Shear Wall Elevation Mimic
  const segs = result.segWalls;
  const gapPx = 22;
  const totalSegLen = Math.max(segs.reduce((s, w) => s + Math.max(w.lengthFt, 1), 0), 4);
  const maxSegH = Math.max(...segs.map((w) => w.heightFt || 9), 8);
  const usableW = Math.max(200, drawW - Math.max(0, segs.length - 1) * gapPx);
  const baseY = padTop + drawH;

  let cursorX = (W - (usableW + Math.max(0, segs.length - 1) * gapPx)) / 2;

  return (
    <div className="diagram-card" aria-label={`Grid elevation schematic for ${gridLine.name}`}>
      <div className="diagram-head">
        <span className="diagram-title">{gridLine.name}</span>
        <span className="diagram-meta">
          {gridLine.story} · Segmented Elevation Schematic
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="grid-svg" role="img">
        <defs>
          <pattern id="wsp-hatch-seg" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#0284c7" strokeWidth="1.2" strokeOpacity="0.32" />
          </pattern>
          <marker id="arrow-head-seg" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
            <polygon points="0 0, 8 3, 0 6" fill="#0f172a" />
          </marker>
        </defs>

        {/* Foundation Line */}
        <line x1={padL - 10} y1={baseY} x2={W - padR + 10} y2={baseY} stroke="#334155" strokeWidth="3" />

        {/* Lateral Load Arrow */}
        <line
          x1={padL - 32}
          y1={padTop + 12}
          x2={padL + 6}
          y2={padTop + 12}
          stroke="#0f172a"
          strokeWidth="2.2"
          markerEnd="url(#arrow-head-seg)"
        />
        <text x={padL - 34} y={padTop + 5} fontSize="10.5" fontWeight="700" fill="#0f172a" textAnchor="end">
          V = {forceVal.toLocaleString()} lb
        </text>

        {segs.length === 0 ? (
          <text x={W / 2} y={baseY - 40} fontSize="12" fill="#64748b" textAnchor="middle">
            Add wall segments below to see the grid schematic
          </text>
        ) : (
          segs.map((seg) => {
            const swPx = Math.max(48, (Math.max(seg.lengthFt, 1) / totalSegLen) * usableW);
            const shPx = Math.max(48, (Math.max(seg.heightFt, 1) / maxSegH) * (drawH - 6));
            const x = cursorX;
            const y = baseY - shPx;
            cursorX += swPx + gapPx;

            return (
              <g key={seg.id}>
                <rect x={x} y={y} width={swPx} height={shPx} fill="url(#wsp-hatch-seg)" stroke="#0f172a" strokeWidth="2" />
                <text x={x + swPx / 2} y={y + shPx / 2 - 2} fontSize="11" fontWeight="700" fill="#0c4a6e" textAnchor="middle">
                  {seg.swCode}
                </text>
                <text x={x + swPx / 2} y={y + shPx / 2 + 12} fontSize="9.5" fontWeight="600" fill="#334155" textAnchor="middle">
                  {seg.lengthFt}′ × {seg.heightFt}′
                </text>
                {/* HDUE / Strap Tie Icons */}
                <rect x={x + 2} y={baseY - 14} width="6" height="14" fill={tieColor} rx="1" />
                <rect x={x + swPx - 8} y={baseY - 14} width="6" height="14" fill={tieColor} rx="1" />
                <text x={x + swPx / 2} y={baseY + 15} fontSize="9" fontWeight="700" fill={tieColor} textAnchor="middle">
                  {tieLabel}
                </text>
              </g>
            );
          })
        )}

        <text x={W / 2} y={baseY + 38} fontSize="10.5" fontWeight="600" fill="#334155" textAnchor="middle">
          {segs.length} Segment{segs.length === 1 ? '' : 's'} · Total Length:{' '}
          {segs.reduce((s, w) => s + w.lengthFt, 0).toFixed(1)} ft
        </text>
      </svg>
    </div>
  );
}
