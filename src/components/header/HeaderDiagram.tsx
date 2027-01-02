import { formatFeetInches } from '../../lib/header/engineered';

interface HeaderDiagramProps {
  mark: string;
  spanFt: number;
  openingHeightIn: number;
  trimmerCutIn: number;
  kingCutIn?: number;
  floorToFloorFt?: number;
  headerLabel: string;
  trimmers: number | null;
  kingStuds: number | null;
  status: 'ok' | 'eng' | 'missing';
}

export function HeaderDiagram({
  mark,
  spanFt,
  openingHeightIn,
  trimmerCutIn,
  kingCutIn,
  floorToFloorFt,
  headerLabel,
  trimmers,
  kingStuds,
  status,
}: HeaderDiagramProps) {
  const W = 440;
  const H = 228;

  const kingCount = Math.max(0, Math.min(kingStuds ?? 1, 5));
  const trimCount = Math.max(0, Math.min(trimmers ?? 1, 4));
  const studW = 7;

  const kingBlockW = Math.max(1, kingCount) * studW;
  const trimBlockW = Math.max(1, trimCount) * studW;
  const openW = Math.max(120, Math.min(230, 110 + spanFt * 6.5));
  const totalW = openW + (kingBlockW + trimBlockW) * 2;
  const x0 = (W - totalW) / 2;

  const topPlateY = 26;
  const topPlateH = 8;
  const hdrY = topPlateY + topPlateH + 14;
  const hdrH = Math.max(26, Math.min(44, 22 + spanFt * 1.1));
  const openY = hdrY + hdrH;
  const openH = Math.max(82, Math.min(106, 62 + openingHeightIn * 0.28));
  const botPlateY = openY + openH;
  const botPlateH = 7;

  const hdrColor = status === 'eng' ? '#fee2e2' : status === 'missing' ? '#fef3c7' : '#fed7aa';
  const hdrStroke = status === 'eng' ? '#b91c1c' : status === 'missing' ? '#b45309' : '#c2410c';

  const leftKingX = x0;
  const leftTrimX = x0 + kingBlockW;
  const openX = leftTrimX + trimBlockW;
  const rightTrimX = openX + openW;
  const rightKingX = rightTrimX + trimBlockW;

  const renderStuds = (startX: number, count: number, fill: string, stroke: string, y: number, h: number) =>
    Array.from({ length: count }).map((_, i) => (
      <rect
        key={`${startX}-${i}`}
        x={startX + i * studW}
        y={y}
        width={studW - 1}
        height={h}
        fill={fill}
        stroke={stroke}
        strokeWidth="0.9"
        rx="0.8"
      />
    ));

  return (
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 10,
        overflow: 'hidden',
        background: '#fff',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 10px',
          background: '#f8fafc',
          borderBottom: '1px solid #e2e8f0',
          fontSize: '0.72rem',
          fontWeight: 700,
          color: '#334155',
        }}
      >
        <span>Header Framing Elevation — {mark}</span>
        <span style={{ fontFamily: 'var(--font-mono)', color: '#64748b' }}>
          Span {spanFt}′-0″ · RO {formatFeetInches(openingHeightIn)}{floorToFloorFt ? ` · F2F ${floorToFloorFt}′-0″` : ''}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block', background: '#fff' }}
        role="img"
        aria-label={`Header framing schematic for ${mark}`}
      >
        {/* Top Plate */}
        <rect
          x={x0 - 16}
          y={topPlateY}
          width={totalW + 32}
          height={topPlateH}
          fill="#e2e8f0"
          stroke="#64748b"
          strokeWidth="1"
        />

        {/* Cripple studs above header */}
        {[0.2, 0.4, 0.6, 0.8].map((f) => {
          const cx = openX + f * openW;
          return (
            <rect
              key={f}
              x={cx - 2.5}
              y={topPlateY + topPlateH}
              width={5}
              height={hdrY - (topPlateY + topPlateH)}
              fill="#f1f5f9"
              stroke="#94a3b8"
              strokeWidth="0.8"
            />
          );
        })}

        {/* King Studs (full height: top plate to bottom plate) */}
        {renderStuds(leftKingX, kingCount, '#cbd5e1', '#334155', topPlateY + topPlateH, botPlateY - (topPlateY + topPlateH))}
        {renderStuds(rightKingX, kingCount, '#cbd5e1', '#334155', topPlateY + topPlateH, botPlateY - (topPlateY + topPlateH))}

        {/* Trimmers / Jack Studs (under header to bottom plate) */}
        {renderStuds(leftTrimX, trimCount, '#fde68a', '#b45309', openY, openH)}
        {renderStuds(rightTrimX, trimCount, '#fde68a', '#b45309', openY, openH)}

        {/* Header Beam */}
        <rect
          x={leftTrimX}
          y={hdrY}
          width={openW + trimBlockW * 2}
          height={hdrH}
          fill={hdrColor}
          stroke={hdrStroke}
          strokeWidth="1.6"
          rx="1.5"
        />
        <text
          x={openX + openW / 2}
          y={hdrY + hdrH / 2 + 4}
          fontSize="10.5"
          fontWeight="700"
          fill={hdrStroke}
          textAnchor="middle"
        >
          {headerLabel || 'ENGINEERED HEADER'}
        </text>

        {/* Rough Opening with dashed diagonals */}
        <rect
          x={openX}
          y={openY}
          width={openW}
          height={openH}
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth="1"
          strokeDasharray="4 3"
        />
        <line x1={openX} y1={openY} x2={openX + openW} y2={openY + openH} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
        <line x1={openX + openW} y1={openY} x2={openX} y2={openY + openH} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />

        {/* Opening center callout */}
        <text x={openX + openW / 2} y={openY + openH / 2 - 4} fontSize="10" fontWeight="700" fill="#0f172a" textAnchor="middle">
          OPENING (RO)
        </text>
        <text x={openX + openW / 2} y={openY + openH / 2 + 10} fontSize="9.5" fill="#475569" textAnchor="middle" fontFamily="monospace">
          {spanFt}′-0″ W × {formatFeetInches(openingHeightIn)} H
        </text>

        {/* Bottom Plate */}
        <rect
          x={x0 - 16}
          y={botPlateY}
          width={totalW + 32}
          height={botPlateH}
          fill="#e2e8f0"
          stroke="#64748b"
          strokeWidth="1"
        />

        {/* Top Span Dimension Line */}
        <line x1={openX} y1={14} x2={openX + openW} y2={14} stroke="#0f172a" strokeWidth="1" />
        <line x1={openX} y1={9} x2={openX} y2={19} stroke="#0f172a" strokeWidth="1" />
        <line x1={openX + openW} y1={9} x2={openX + openW} y2={19} stroke="#0f172a" strokeWidth="1" />
        <text x={openX + openW / 2} y={11} fontSize="9.5" fontWeight="700" fill="#0f172a" textAnchor="middle">
          SPAN = {spanFt}′-0″
        </text>

        {/* Legend Labels at Bottom */}
        <g fontSize="8" fontWeight="600">
          <rect x={14} y={H - 18} width={10} height={8} fill="#cbd5e1" stroke="#334155" strokeWidth="0.8" />
          <text x={28} y={H - 11} fill="#334155">
            Kings: {kingStuds ?? '—'} ea{kingCutIn ? ` (${formatFeetInches(kingCutIn)})` : ''}
          </text>

          <rect x={172} y={H - 18} width={10} height={8} fill="#fde68a" stroke="#b45309" strokeWidth="0.8" />
          <text x={186} y={H - 11} fill="#92400e">
            Trimmers: {trimmers ?? '—'} ea ({formatFeetInches(trimmerCutIn)})
          </text>

          <rect x={358} y={H - 18} width={10} height={8} fill={hdrColor} stroke={hdrStroke} strokeWidth="0.8" />
          <text x={372} y={H - 11} fill={hdrStroke}>
            Header
          </text>
        </g>
      </svg>
    </div>
  );
}
