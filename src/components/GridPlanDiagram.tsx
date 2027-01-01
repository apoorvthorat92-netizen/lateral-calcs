import type { GridLineItem } from '../lib/types';

interface GridPlanDiagramProps {
  levelName: string;
  levelGridLines: GridLineItem[];
  activeGridId: string;
  buildingLengthFt: number;
  buildingWidthFt: number;
  onSelectGrid: (id: string) => void;
}

/**
 * Extracts a short grid tag such as "A", "B", "1", "2" from names like
 * "MAIN FLOOR GRID A", "2ND FLOOR GRID 2", "Grid C", etc.
 */
export function extractGridTag(name: string): string {
  const m = name.match(/\bGRID\s+([A-Z0-9]+)\b/i);
  if (m) return m[1].toUpperCase();
  const parts = name.trim().split(/\s+/);
  const last = parts[parts.length - 1] ?? '';
  if (/^[A-Z0-9]{1,3}$/i.test(last)) return last.toUpperCase();
  return '';
}

function isHorizontalTag(tag: string): boolean {
  return /^[A-Z]+$/.test(tag);
}

function isVerticalTag(tag: string): boolean {
  return /^[0-9]+$/.test(tag);
}

export function GridPlanDiagram({
  levelName,
  levelGridLines,
  activeGridId,
  buildingLengthFt,
  buildingWidthFt,
  onSelectGrid,
}: GridPlanDiagramProps) {
  const W = 380;
  const H = 220;
  const padX = 52;
  const padY = 38;
  const boxW = W - padX * 2;
  const boxH = H - padY * 2;

  // Map existing grids on this level by extracted tag
  const horizMap = new Map<string, GridLineItem>();
  const vertMap = new Map<string, GridLineItem>();

  for (const gl of levelGridLines) {
    const tag = extractGridTag(gl.name);
    if (isHorizontalTag(tag)) horizMap.set(tag, gl);
    else if (isVerticalTag(tag)) vertMap.set(tag, gl);
  }

  // Always show at least A, B, C (horizontal) and 1, 2, 3 (vertical)
  const hTags = Array.from(new Set(['A', 'B', 'C', ...horizMap.keys()])).sort();
  const vTags = Array.from(new Set(['1', '2', '3', ...vertMap.keys()])).sort(
    (a, b) => Number(a) - Number(b)
  );

  const activeGrid = levelGridLines.find((g) => g.id === activeGridId);
  const activeTag = activeGrid ? extractGridTag(activeGrid.name) : '';

  return (
    <div className="diagram-card" aria-label={`Grid line plan for ${levelName}`}>
      <div className="diagram-head">
        <span className="diagram-title">Grid Line Plan</span>
        <span className="diagram-meta">
          {levelName} · {buildingLengthFt}′ × {buildingWidthFt}′
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="grid-svg" role="img">
        {/* Building Footprint */}
        <rect
          x={padX}
          y={padY}
          width={boxW}
          height={boxH}
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth="1.4"
          rx="2"
        />

        {/* Horizontal Grid Lines (A, B, C...) */}
        {hTags.map((tag, i) => {
          const frac = hTags.length === 1 ? 0.5 : i / (hTags.length - 1);
          const y = padY + frac * boxH;
          const gl = horizMap.get(tag);
          const isActive = activeTag === tag || (gl && gl.id === activeGridId);
          const hasGrid = Boolean(gl);

          return (
            <g
              key={`h-${tag}`}
              style={{ cursor: gl ? 'pointer' : 'default' }}
              onClick={() => gl && onSelectGrid(gl.id)}
            >
              {isActive && (
                <rect
                  x={padX}
                  y={y - 6}
                  width={boxW}
                  height={12}
                  fill="rgba(2, 132, 199, 0.16)"
                  rx="2"
                />
              )}
              <line
                x1={padX - 14}
                y1={y}
                x2={padX + boxW + 14}
                y2={y}
                stroke={isActive ? '#0284c7' : hasGrid ? '#334155' : '#cbd5e1'}
                strokeWidth={isActive ? 3 : hasGrid ? 1.6 : 1}
                strokeDasharray={isActive ? undefined : '5 4'}
              />
              {/* Orange HDUE markers on active grid ends */}
              {isActive && (
                <>
                  <circle cx={padX + 2} cy={y} r="4.2" fill="#ea580c" stroke="#fff" strokeWidth="1.2" />
                  <circle cx={padX + boxW - 2} cy={y} r="4.2" fill="#ea580c" stroke="#fff" strokeWidth="1.2" />
                </>
              )}
              {/* Offset wall visual indicator if any wall is offset > 0.75 ft from this grid */}
              {gl && (() => {
                const maxOff = Math.max(
                  0,
                  ...gl.perfWalls.map((w) => w.offsetFromGridFt ?? 0),
                  ...gl.segWalls.map((w) => w.offsetFromGridFt ?? 0)
                );
                if (maxOff <= 0.75) return null;
                const dy = Math.min(10, Math.max(6, maxOff * 2.5));
                return (
                  <g>
                    <line
                      x1={padX + 18}
                      y1={y + dy}
                      x2={padX + boxW - 18}
                      y2={y + dy}
                      stroke="#d97706"
                      strokeWidth="2.2"
                      strokeDasharray="4 2.5"
                    />
                    <text
                      x={padX + boxW - 18}
                      y={y + dy + 9}
                      fontSize="7.5"
                      fontWeight="700"
                      fill="#b45309"
                      textAnchor="end"
                    >
                      Offset {maxOff.toFixed(1)}′
                    </text>
                  </g>
                );
              })()}
              {/* Left Grid Bubble */}
              <circle
                cx={padX - 26}
                cy={y}
                r={11}
                fill={isActive ? '#0284c7' : hasGrid ? '#0f172a' : '#ffffff'}
                stroke={isActive ? '#0284c7' : hasGrid ? '#0f172a' : '#94a3b8'}
                strokeWidth="1.4"
              />
              <text
                x={padX - 26}
                y={y + 3.8}
                fontSize="10"
                fontWeight="700"
                textAnchor="middle"
                fill={isActive || hasGrid ? '#ffffff' : '#64748b'}
              >
                {tag}
              </text>
            </g>
          );
        })}

        {/* Vertical Grid Lines (1, 2, 3...) */}
        {vTags.map((tag, i) => {
          const frac = vTags.length === 1 ? 0.5 : i / (vTags.length - 1);
          const x = padX + frac * boxW;
          const gl = vertMap.get(tag);
          const isActive = activeTag === tag || (gl && gl.id === activeGridId);
          const hasGrid = Boolean(gl);

          return (
            <g
              key={`v-${tag}`}
              style={{ cursor: gl ? 'pointer' : 'default' }}
              onClick={() => gl && onSelectGrid(gl.id)}
            >
              {isActive && (
                <rect
                  x={x - 6}
                  y={padY}
                  width={12}
                  height={boxH}
                  fill="rgba(2, 132, 199, 0.16)"
                  rx="2"
                />
              )}
              <line
                x1={x}
                y1={padY - 12}
                x2={x}
                y2={padY + boxH + 12}
                stroke={isActive ? '#0284c7' : hasGrid ? '#334155' : '#cbd5e1'}
                strokeWidth={isActive ? 3 : hasGrid ? 1.6 : 1}
                strokeDasharray={isActive ? undefined : '5 4'}
              />
              {/* Orange HDUE markers on active grid ends */}
              {isActive && (
                <>
                  <circle cx={x} cy={padY + 2} r="4.2" fill="#ea580c" stroke="#fff" strokeWidth="1.2" />
                  <circle cx={x} cy={padY + boxH - 2} r="4.2" fill="#ea580c" stroke="#fff" strokeWidth="1.2" />
                </>
              )}
              {/* Offset wall visual indicator if any wall is offset > 0.75 ft from this grid */}
              {gl && (() => {
                const maxOff = Math.max(
                  0,
                  ...gl.perfWalls.map((w) => w.offsetFromGridFt ?? 0),
                  ...gl.segWalls.map((w) => w.offsetFromGridFt ?? 0)
                );
                if (maxOff <= 0.75) return null;
                const dx = Math.min(10, Math.max(6, maxOff * 2.5));
                return (
                  <g>
                    <line
                      x1={x + dx}
                      y1={padY + 14}
                      x2={x + dx}
                      y2={padY + boxH - 14}
                      stroke="#d97706"
                      strokeWidth="2.2"
                      strokeDasharray="4 2.5"
                    />
                  </g>
                );
              })()}
              {/* Top Grid Bubble */}
              <circle
                cx={x}
                cy={padY - 22}
                r={11}
                fill={isActive ? '#0284c7' : hasGrid ? '#0f172a' : '#ffffff'}
                stroke={isActive ? '#0284c7' : hasGrid ? '#0f172a' : '#94a3b8'}
                strokeWidth="1.4"
              />
              <text
                x={x}
                y={padY - 18.2}
                fontSize="10"
                fontWeight="700"
                textAnchor="middle"
                fill={isActive || hasGrid ? '#ffffff' : '#64748b'}
              >
                {tag}
              </text>
            </g>
          );
        })}

        {/* Compact legend */}
        <text x={W / 2} y={H - 8} fontSize="9.5" fill="#64748b" textAnchor="middle">
          Horizontal: A, B, C… · Vertical: 1, 2, 3… · Orange = HDUE · Amber = Offset
        </text>
      </svg>
    </div>
  );
}
