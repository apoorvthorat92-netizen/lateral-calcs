import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileUp, Sparkles, Trash2, X } from 'lucide-react';
import {
  analyzeDxfFloorPlan,
  buildAutoDesignedState,
  generateSampleDxfString,
  loadDxfPreset,
  parseDxfString,
  pickDefaultLayer,
  saveDxfPreset,
  type AnalyzedDxfPlan,
  type AutoDesignResult,
  type DxfUnit,
  type ParsedDxf,
} from '../lib/dxf';
import type { LateralProjectState, StoryLevel } from '../lib/types';

interface DxfImportModalProps {
  state: LateralProjectState;
  onClose: () => void;
  onApply: (result: AutoDesignResult) => void;
}

const LEVELS: StoryLevel[] = ['First Story', 'Second Story', 'Third Story'];

export function DxfImportModal({ state, onClose, onApply }: DxfImportModalProps) {
  const savedPreset = useMemo(() => loadDxfPreset(), []);
  const [filesByLevel, setFilesByLevel] = useState<Partial<Record<StoryLevel, ParsedDxf>>>({});
  const [previewLevel, setPreviewLevel] = useState<StoryLevel>('First Story');
  const [gridLayer, setGridLayer] = useState<string>(savedPreset.gridLayer ?? 'S-Grids');
  const [wallLayer, setWallLayer] = useState<string>(savedPreset.wallLayer ?? 'S-Bearingwalls');
  const [interiorWallLayer, setInteriorWallLayer] = useState<string>(
    savedPreset.interiorWallLayer ?? 'S-nonbearing'
  );
  const [unitOverride, setUnitOverride] = useState<'auto' | DxfUnit>('auto');
  const [defaultWallHeightFt, setDefaultWallHeightFt] = useState<number>(
    savedPreset.defaultWallHeightFt ?? 9
  );
  const [matchToleranceFt, setMatchToleranceFt] = useState<number>(
    savedPreset.matchToleranceFt ?? 0.75
  );
  const [importMode, setImportMode] = useState<'SEG' | 'PERF_AUTO'>(
    savedPreset.importMode ?? 'SEG'
  );
  const [autoSelectSw, setAutoSelectSw] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOverLevel, setDragOverLevel] = useState<StoryLevel | null>(null);

  const fileInputRefs = useRef<Partial<Record<StoryLevel, HTMLInputElement | null>>>({});

  const allLayers = useMemo(() => {
    const s = new Set<string>();
    Object.values(filesByLevel).forEach((p) => p?.layers.forEach((l) => s.add(l)));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [filesByLevel]);

  const handleUpload = async (lvl: StoryLevel, file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    if (!file.name.toLowerCase().endsWith('.dxf')) {
      setErrorMsg('Please upload a .dxf file (in AutoCAD/Revit: Save As → DXF).');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseDxfString(text, file.name);
      if (parsed.lines.length === 0) {
        setErrorMsg(`No LINE or POLYLINE geometry found in "${file.name}".`);
        return;
      }
      setFilesByLevel((prev) => {
        const next = { ...prev, [lvl]: parsed };
        if (Object.keys(prev).length === 0) {
          setGridLayer(pickDefaultLayer(parsed.layers, 'S-Grids', ['s-grid', 'grid']));
          setWallLayer(pickDefaultLayer(parsed.layers, 'S-Bearingwalls', ['bearing', 's-sw', 'wall']));
          const nonbearingMatch = parsed.layers.find(
            (l) => l.toLowerCase() === 's-nonbearing' || l.toLowerCase().includes('nonbearing') || l.toLowerCase().includes('interior')
          );
          setInteriorWallLayer(nonbearingMatch ?? '');
        }
        return next;
      });
      setPreviewLevel(lvl);
    } catch {
      setErrorMsg(`Could not read "${file.name}". Make sure it is an ASCII .dxf file.`);
    }
  };

  const analyzedByLevel = useMemo<Partial<Record<StoryLevel, AnalyzedDxfPlan>>>(() => {
    const out: Partial<Record<StoryLevel, AnalyzedDxfPlan>> = {};
    for (const lvl of LEVELS) {
      const p = filesByLevel[lvl];
      if (!p) continue;
      const unit: DxfUnit = unitOverride === 'auto' ? (p.detectedUnit ?? 'ft') : unitOverride;
      out[lvl] = analyzeDxfFloorPlan(p, {
        gridLayer,
        wallLayer,
        interiorWallLayer: interiorWallLayer || undefined,
        unit,
        matchToleranceFt,
        offsetLimitFt: 4.0,
      });
    }
    return out;
  }, [filesByLevel, gridLayer, wallLayer, interiorWallLayer, unitOverride, matchToleranceFt]);

  const uploadedLevels = LEVELS.filter((lvl) => Boolean(analyzedByLevel[lvl]));
  const activePlan =
    analyzedByLevel[previewLevel] ?? (uploadedLevels.length > 0 ? analyzedByLevel[uploadedLevels[0]] : undefined);
  const activeParsed =
    filesByLevel[previewLevel] ?? (uploadedLevels.length > 0 ? filesByLevel[uploadedLevels[0]] : undefined);

  const handleDownloadSample = () => {
    const content = generateSampleDxfString();
    const blob = new Blob([content], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-floor-plan.dxf';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    if (uploadedLevels.length === 0) return;
    saveDxfPreset({
      gridLayer,
      wallLayer,
      interiorWallLayer,
      defaultWallHeightFt: Math.max(4, defaultWallHeightFt || 9),
      matchToleranceFt: Math.max(0.1, matchToleranceFt || 0.75),
      importMode,
    });
    const result = buildAutoDesignedState(state, analyzedByLevel, {
      defaultWallHeightFt: Math.max(4, defaultWallHeightFt || 9),
      autoSelectSw,
      importMode,
    });
    onApply(result);
  };

  // Preview SVG math
  const svgW = 620;
  const svgH = 260;
  const pad = 34;

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dxf-import-title"
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 820, maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h3 id="dxf-import-title" style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>
              Import DXF Floor Plans &amp; Auto-Design
            </h3>
            <p className="field-hint" style={{ marginTop: 2 }}>
              Upload separate <code>.dxf</code> plans per level using layers <strong>S-Grids</strong> (lines + grid name text), <strong>S-Bearingwalls</strong>, and optional <strong>S-nonbearing</strong> (interior shear walls).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadSample}>
              <Download size={13} /> Sample DXF
            </button>
            <button type="button" className="btn btn-danger-ghost btn-sm" aria-label="Close modal" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="workspace-toast err" role="alert">
            {errorMsg}
          </div>
        )}

        {/* Per-Story Upload Slots */}
        <div className="grid-3">
          {LEVELS.map((lvl) => {
            const p = filesByLevel[lvl];
            const an = analyzedByLevel[lvl];
            return (
              <div
                key={lvl}
                className={`sheet-block ${dragOverLevel === lvl ? 'drop-active' : ''}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  borderColor: p && previewLevel === lvl ? '#0284c7' : undefined,
                  background: p ? 'var(--accent-soft)' : 'var(--surface-subtle)',
                  cursor: p ? 'pointer' : undefined,
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverLevel(lvl);
                }}
                onDragLeave={() => {
                  if (dragOverLevel === lvl) setDragOverLevel(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverLevel(null);
                  const f = e.dataTransfer.files?.[0];
                  void handleUpload(lvl, f);
                }}
                onClick={() => {
                  if (p) setPreviewLevel(lvl);
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.8rem' }}>{lvl}</strong>
                  {p && (
                    <button
                      type="button"
                      className="btn btn-danger-ghost"
                      style={{ padding: 2 }}
                      title={`Remove ${lvl}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFilesByLevel((prev) => {
                          const next = { ...prev };
                          delete next[lvl];
                          return next;
                        });
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                <input
                  ref={(el) => {
                    fileInputRefs.current[lvl] = el;
                  }}
                  type="file"
                  accept=".dxf"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleUpload(lvl, f);
                  }}
                />
                {p && an ? (
                  <div style={{ fontSize: '0.73rem', color: 'var(--ink-secondary)' }}>
                    <div style={{ fontWeight: 600, color: '#0369a1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.fileName}
                    </div>
                    <div>
                      {an.horizontalGrids.length}H × {an.verticalGrids.length}V grids · {an.matchedWalls.length} walls
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.69rem', color: 'var(--ink-muted)' }}>
                      {an.exteriorWallLf} LF ext · {an.interiorWallLf} LF int · {an.detectedOpenings.length} opening{an.detectedOpenings.length === 1 ? '' : 's'}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => fileInputRefs.current[lvl]?.click()}
                  >
                    <FileUp size={13} /> Upload .DXF
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Layer & Parsing Settings */}
        <div className="grid-3">
          <div className="field-group">
            <label className="field-label">Grid Layer</label>
            {allLayers.length > 0 ? (
              <select className="select-input" value={gridLayer} onChange={(e) => setGridLayer(e.target.value)}>
                {allLayers.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            ) : (
              <input className="text-input mono" value={gridLayer} onChange={(e) => setGridLayer(e.target.value)} />
            )}
          </div>
          <div className="field-group">
            <label className="field-label">Bearing Wall Layer</label>
            {allLayers.length > 0 ? (
              <select className="select-input" value={wallLayer} onChange={(e) => setWallLayer(e.target.value)}>
                {allLayers.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            ) : (
              <input className="text-input mono" value={wallLayer} onChange={(e) => setWallLayer(e.target.value)} />
            )}
          </div>
          <div className="field-group">
            <label className="field-label">Interior Wall Layer (Optional)</label>
            {allLayers.length > 0 ? (
              <select
                className="select-input"
                value={interiorWallLayer}
                onChange={(e) => setInteriorWallLayer(e.target.value)}
              >
                <option value="">(None)</option>
                {allLayers.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            ) : (
              <input
                className="text-input mono"
                placeholder="S-nonbearing"
                value={interiorWallLayer}
                onChange={(e) => setInteriorWallLayer(e.target.value)}
              />
            )}
          </div>
        </div>
        <div className="grid-4">
          <div className="field-group">
            <label className="field-label">Units</label>
            <select
              className="select-input"
              value={unitOverride}
              onChange={(e) => setUnitOverride(e.target.value as 'auto' | DxfUnit)}
            >
              <option value="auto">Auto{activeParsed?.detectedUnit ? ` (${activeParsed.detectedUnit})` : ' (ft)'}</option>
              <option value="ft">Feet (ft)</option>
              <option value="in">Inches (in)</option>
              <option value="mm">Millimeters (mm)</option>
              <option value="m">Meters (m)</option>
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">Default Wall Height (ft)</label>
            <input
              type="number"
              className="text-input mono"
              min={4}
              step={0.5}
              value={defaultWallHeightFt}
              onChange={(e) => setDefaultWallHeightFt(Number(e.target.value) || 9)}
            />
          </div>
          <div className="field-group">
            <label className="field-label">Collinear Tolerance (ft)</label>
            <input
              type="number"
              className="text-input mono"
              min={0.1}
              step={0.25}
              title="Walls within this distance match cleanly; walls up to 4.0 ft are pulled in with an offset warning"
              value={matchToleranceFt}
              onChange={(e) => setMatchToleranceFt(Number(e.target.value) || 0.75)}
            />
          </div>
          <div className="field-group">
            <label className="field-label">Wall Import Mode</label>
            <select
              className="select-input"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'SEG' | 'PERF_AUTO')}
              title="Auto-Perforated groups multiple gapped piers on a grid line into a single Perforated Shear Wall (P1)"
            >
              <option value="SEG">Segmented (S1, S2…)</option>
              <option value="PERF_AUTO">Auto-Perforated (P1)</option>
            </select>
          </div>
        </div>

        {/* Live SVG Preview */}
        {activePlan && (
          <div className="diagram-card">
            <div className="diagram-head">
              <span className="diagram-title">
                Detected Plan — {previewLevel}
              </span>
              <span className="diagram-meta">
                {activePlan.totalWidthFt.toFixed(1)}′ × {activePlan.totalHeightFt.toFixed(1)}′ · {activePlan.matchedWalls.length} matched
                {activePlan.interiorWallCount > 0 ? ` (${activePlan.interiorWallCount} interior)` : ''}
                {activePlan.offsetWallCount > 0 ? ` · ${activePlan.offsetWallCount} offset ≤4′` : ''}
                {activePlan.unmatchedWalls.length > 0 ? ` · ${activePlan.unmatchedWalls.length} unmatched` : ''}
              </span>
            </div>
            {(() => {
              const b = activePlan.boundsFt;
              const spanX = Math.max(b.maxX - b.minX, 1);
              const spanY = Math.max(b.maxY - b.minY, 1);
              const scale = Math.min((svgW - pad * 2) / spanX, (svgH - pad * 2) / spanY);
              const ox = (svgW - spanX * scale) / 2;
              const oy = (svgH - spanY * scale) / 2;
              const mx = (x: number) => ox + (x - b.minX) * scale;
              const my = (y: number) => svgH - (oy + (y - b.minY) * scale);

              return (
                <>
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block', background: '#fff' }}>
                    {/* Horizontal Grids */}
                    {activePlan.horizontalGrids.map((h) => (
                      <g key={`h-${h.label}`}>
                        <line
                          x1={pad}
                          y1={my(h.rawPos)}
                          x2={svgW - pad}
                          y2={my(h.rawPos)}
                          stroke="#94a3b8"
                          strokeWidth="1"
                          strokeDasharray="5 4"
                        />
                        <circle cx={pad - 12} cy={my(h.rawPos)} r="9" fill="#0f172a" />
                        <text x={pad - 12} y={my(h.rawPos) + 3} fontSize="8" fontWeight="700" fill="#fff" textAnchor="middle">
                          {h.label}
                        </text>
                      </g>
                    ))}
                    {/* Vertical Grids */}
                    {activePlan.verticalGrids.map((v) => (
                      <g key={`v-${v.label}`}>
                        <line
                          x1={mx(v.rawPos)}
                          y1={pad}
                          x2={mx(v.rawPos)}
                          y2={svgH - pad}
                          stroke="#94a3b8"
                          strokeWidth="1"
                          strokeDasharray="5 4"
                        />
                        <circle cx={mx(v.rawPos)} cy={pad - 12} r="9" fill="#0f172a" />
                        <text x={mx(v.rawPos)} y={pad - 9} fontSize="8" fontWeight="700" fill="#fff" textAnchor="middle">
                          {v.label}
                        </text>
                      </g>
                    ))}
                    {/* Unmatched walls (> 4 ft from any grid) */}
                    {activePlan.unmatchedWalls.map((w, i) => (
                      <line
                        key={`u-${i}`}
                        x1={mx(w.x1Ft)}
                        y1={my(w.y1Ft)}
                        x2={mx(w.x2Ft)}
                        y2={my(w.y2Ft)}
                        stroke="#dc2626"
                        strokeWidth="3"
                        strokeDasharray="4 3"
                      />
                    ))}
                    {/* Matched walls */}
                    {activePlan.matchedWalls.map((w, i) => {
                      const stroke = w.isOffset
                        ? '#d97706'
                        : w.isInterior
                          ? '#0284c7'
                          : '#0f766e';
                      return (
                        <line
                          key={`m-${i}`}
                          x1={mx(w.x1Ft)}
                          y1={my(w.y1Ft)}
                          x2={mx(w.x2Ft)}
                          y2={my(w.y2Ft)}
                          stroke={stroke}
                          strokeWidth="5"
                          strokeLinecap="round"
                        />
                      );
                    })}
                  </svg>
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', padding: '6px 12px', fontSize: '0.72rem', color: 'var(--ink-secondary)', borderTop: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 12, height: 4, borderRadius: 2, background: '#0f766e', display: 'inline-block' }} /> Bearing
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 12, height: 4, borderRadius: 2, background: '#0284c7', display: 'inline-block' }} /> Interior (S-nonbearing)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 12, height: 4, borderRadius: 2, background: '#d97706', display: 'inline-block' }} /> Offset (0.75–4′)
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ width: 12, height: 0, borderTop: '2.5px dashed #dc2626', display: 'inline-block' }} /> Unmatched (&gt;4′)
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {activePlan && activePlan.warnings.length > 0 && (
          <div className="kpi-card warn" style={{ fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: 3 }}>
            {activePlan.warnings.map((w) => (
              <div key={w} style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--warn)' }}>
                <AlertTriangle size={13} /> <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {activePlan && activePlan.warnings.length === 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: 'var(--ok)', fontWeight: 600 }}>
            <CheckCircle2 size={15} /> Grids and bearing walls matched cleanly!
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoSelectSw}
              onChange={(e) => setAutoSelectSw(e.target.checked)}
            />
            Auto-select lowest passing SW code (SW1–SW5) &amp; pull T_above
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={uploadedLevels.length === 0}
              onClick={handleImport}
            >
              <Sparkles size={15} />
              Import &amp; Auto-Design
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
