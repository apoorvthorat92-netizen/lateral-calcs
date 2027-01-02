import type { AnalyzedDxfPlan } from '../../lib/dxf';
import type { StoryLevel } from '../../lib/types';

interface HeaderPlanDiagramProps {
  level: string;
  levelPlans: Partial<Record<StoryLevel, AnalyzedDxfPlan>>;
  activeMark: string;
  onSelectOpening?: (mark: string, spanFt: number, level: string) => void;
}

export function HeaderPlanDiagram({
  level,
  levelPlans,
  activeMark,
  onSelectOpening,
}: HeaderPlanDiagramProps) {
  const storyKey = (
    level === 'Third Story' || level === 'Second Story' || level === 'First Story'
      ? level
      : 'First Story'
  ) as StoryLevel;

  const plan = levelPlans[storyKey];
  if (!plan) return null;

  const levelIdx = storyKey === 'Third Story' ? 2 : storyKey === 'Second Story' ? 1 : 0;
  const levelPrefix = (levelIdx + 1) * 100;

  const svgW = 680;
  const svgH = 260;
  const pad = 34;

  const b = plan.boundsFt;
  const spanX = Math.max(b.maxX - b.minX, 1);
  const spanY = Math.max(b.maxY - b.minY, 1);
  const scale = Math.min((svgW - pad * 2) / spanX, (svgH - pad * 2) / spanY);
  const ox = (svgW - spanX * scale) / 2;
  const oy = (svgH - spanY * scale) / 2;
  const mx = (x: number) => ox + (x - b.minX) * scale;
  const my = (y: number) => svgH - (oy + (y - b.minY) * scale);

  const normalizedActive = activeMark.trim().toUpperCase();

  return (
    <div className="diagram-card" aria-label={`DXF header plan for ${storyKey}`}>
      <div className="diagram-head">
        <span className="diagram-title">Uploaded DXF Plan — {storyKey} (Header Locations)</span>
        <span className="diagram-meta">
          {plan.detectedOpenings.length} header{plan.detectedOpenings.length === 1 ? '' : 's'} detected ·{' '}
          <span style={{ color: '#ea580c', fontWeight: 700 }}>Orange = Active ({activeMark})</span>
        </span>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{ width: '100%', height: 'auto', display: 'block', background: '#fff' }}
        role="img"
      >
        {/* Horizontal Grids */}
        {plan.horizontalGrids.map((h) => (
          <g key={`hh-${h.label}`}>
            <line
              x1={pad}
              y1={my(h.rawPos)}
              x2={svgW - pad}
              y2={my(h.rawPos)}
              stroke="#cbd5e1"
              strokeWidth="1"
              strokeDasharray="5 4"
            />
            <circle cx={pad - 13} cy={my(h.rawPos)} r="9" fill="#0f172a" />
            <text
              x={pad - 13}
              y={my(h.rawPos) + 3}
              fontSize="8"
              fontWeight="700"
              fill="#fff"
              textAnchor="middle"
            >
              {h.label}
            </text>
          </g>
        ))}

        {/* Vertical Grids */}
        {plan.verticalGrids.map((v) => (
          <g key={`hv-${v.label}`}>
            <line
              x1={mx(v.rawPos)}
              y1={pad}
              x2={mx(v.rawPos)}
              y2={svgH - pad}
              stroke="#cbd5e1"
              strokeWidth="1"
              strokeDasharray="5 4"
            />
            <circle cx={mx(v.rawPos)} cy={pad - 13} r="9" fill="#0f172a" />
            <text
              x={mx(v.rawPos)}
              y={pad - 10}
              fontSize="8"
              fontWeight="700"
              fill="#fff"
              textAnchor="middle"
            >
              {v.label}
            </text>
          </g>
        ))}

        {/* Matched Walls */}
        {plan.matchedWalls.map((w, i) => (
          <line
            key={`hw-${i}`}
            x1={mx(w.x1Ft)}
            y1={my(w.y1Ft)}
            x2={mx(w.x2Ft)}
            y2={my(w.y2Ft)}
            stroke={w.isInterior ? '#64748b' : '#0f766e'}
            strokeWidth={w.isInterior ? '3' : '4.5'}
            strokeLinecap="round"
            opacity="0.72"
          />
        ))}

        {/* Detected Header Openings (clickable, active highlighted in ORANGE) */}
        {plan.detectedOpenings.map((op, i) => {
          const mark = `HB${levelPrefix + i + 1}`;
          const isActive = mark === normalizedActive;
          const x1 = op.axis === 'H' ? mx(op.startFt) : mx(op.planXFt ?? 0);
          const x2 = op.axis === 'H' ? mx(op.endFt) : mx(op.planXFt ?? 0);
          const y1 = op.axis === 'H' ? my(op.planYFt ?? 0) : my(op.startFt);
          const y2 = op.axis === 'H' ? my(op.planYFt ?? 0) : my(op.endFt);
          const cx = (x1 + x2) / 2;
          const cy = (y1 + y2) / 2;

          return (
            <g
              key={mark}
              style={{ cursor: onSelectOpening ? 'pointer' : 'default' }}
              onClick={() => onSelectOpening?.(mark, op.scheduleSpanFt, storyKey)}
            >
              {isActive && (
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="rgba(234, 88, 12, 0.3)"
                  strokeWidth="15"
                  strokeLinecap="round"
                />
              )}
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isActive ? '#ea580c' : '#0284c7'}
                strokeWidth={isActive ? '7' : '5'}
                strokeLinecap="round"
              />
              <rect
                x={cx - 21}
                y={cy - 9}
                width="42"
                height="18"
                rx="4"
                fill={isActive ? '#ea580c' : '#0f172a'}
                stroke="#fff"
                strokeWidth="1.2"
              />
              <text
                x={cx}
                y={cy + 3.2}
                fontSize="8.5"
                fontWeight="700"
                fill="#fff"
                textAnchor="middle"
              >
                {mark}
              </text>
            </g>
          );
        })}
      </svg>

      <div
        style={{
          display: 'flex',
          gap: 14,
          flexWrap: 'wrap',
          padding: '6px 12px',
          fontSize: '0.72rem',
          color: 'var(--ink-secondary)',
          borderTop: '1px solid var(--border)',
          background: 'var(--surface-subtle)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 4, borderRadius: 2, background: '#ea580c', display: 'inline-block' }} /> Active Header ({activeMark})
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 4, borderRadius: 2, background: '#0284c7', display: 'inline-block' }} /> Other Headers (click to select)
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 4, borderRadius: 2, background: '#0f766e', display: 'inline-block' }} /> Bearing Wall
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 4, borderRadius: 2, background: '#64748b', display: 'inline-block' }} /> Interior Wall
        </span>
      </div>
    </div>
  );
}
