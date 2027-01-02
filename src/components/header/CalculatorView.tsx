import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileDown,
  FileSpreadsheet,
  Flame,
  HelpCircle,
  Plus,
  Settings2,
  Snowflake,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_OPENING_HEIGHT_IN,
  FLOOR_TRIB_OPTIONS,
  OPENING_HEIGHT_OPTIONS,
  ROOF_TRIB_OPTIONS,
  SPAN_OPTIONS,
  WALL_DEAD_PSF,
  WALL_HEIGHT_OPTIONS,
} from '../../lib/header/constants';
import {
  computeTrimmerCutLengthIn,
  formatFeetInches,
  resolveHeader,
} from '../../lib/header/engineered';
import { downloadFullReportPdf, downloadScheduleCsv, downloadSchedulePdf } from '../../lib/header/export';
import { nextSuggestedMark, sortItemsByLevel } from '../../lib/header/storage';
import type { ProjectInfo, ProjectState, ScheduleItem, SnowType } from '../../lib/header/types';
import type { AnalyzedDxfPlan } from '../../lib/dxf';
import type { StoryLevel } from '../../lib/types';
import { HeaderDiagram } from './HeaderDiagram';
import { HeaderPlanDiagram } from './HeaderPlanDiagram';

interface CalculatorViewProps {
  project: ProjectInfo;
  items: ScheduleItem[];
  allowedLevels?: string[];
  dxfPlans?: Partial<Record<StoryLevel, AnalyzedDxfPlan>>;
  spanFt: number;
  snowType: SnowType;
  suggestedMark: string;
  onChangeSpan: (span: number) => void;
  onChangeSnowType: (type: SnowType) => void;
  onEditSetup: () => void;
  onAddToReport: (entry: Omit<ScheduleItem, 'id'>) => void;
  onDuplicateItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

type ReportFilter = 'ALL' | 'OK' | 'ENGINEERED' | 'ACTION';

const DEFAULT_ALLOWED_LEVELS = ['First Story', 'Second Story', 'Third Story'];

export function CalculatorView({
  project,
  items,
  allowedLevels = DEFAULT_ALLOWED_LEVELS,
  dxfPlans,
  spanFt,
  snowType,
  suggestedMark,
  onChangeSpan,
  onChangeSnowType,
  onEditSetup,
  onAddToReport,
  onDuplicateItem,
  onDeleteItem,
  onClearAll,
}: CalculatorViewProps) {
  const [level, setLevel] = useState<string>(allowedLevels[0] ?? 'First Story');
  const [customMark, setCustomMark] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [roofTribFt, setRoofTribFt] = useState<number>(project.defaultRoofTrib);
  const [floorTribFt, setFloorTribFt] = useState<number>(project.defaultFloorTrib);
  const [wallHeightFt, setWallHeightFt] = useState<number>(project.defaultWallHeightFt);
  const [floorToFloorFt, setFloorToFloorFt] = useState<number>(9);
  const [openingHeightIn, setOpeningHeightIn] = useState<number>(DEFAULT_OPENING_HEIGHT_IN);
  const [addedToast, setAddedToast] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ReportFilter>('ALL');

  const spanSelectRef = useRef<HTMLSelectElement>(null);

  const exposure = project.defaultExposure;
  const levelSuggestedMark = nextSuggestedMark(items, level);
  const mark = customMark ?? (levelSuggestedMark || suggestedMark);
  const activeSnow = snowType === 'heated' ? project.heatedSnow : project.unheatedSnow;
  const trimmerCutLengthIn = computeTrimmerCutLengthIn(openingHeightIn);
  const kingStudCutLengthIn = Math.max(0, floorToFloorFt * 12 - 4.5); // Floor-to-floor minus 1.5" bottom + 3" double top plate

  useEffect(() => {
    if (!allowedLevels.includes(level)) {
      setLevel(allowedLevels[0] ?? 'First Story');
    }
  }, [allowedLevels, level]);

  useEffect(() => {
    if (!addedToast) return;
    const t = window.setTimeout(() => setAddedToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [addedToast]);

  const result = resolveHeader({
    exposure,
    span_ft: spanFt,
    roof_trib_ft: roofTribFt,
    floor_trib_ft: floorTribFt,
    roof_snow: activeSnow,
    wall_height_ft: wallHeightFt,
    opening_height_in: openingHeightIn,
  });

  const parseHeaderDepthIn = (desc: string): number | null => {
    // Match fractional/decimal inches after "x", e.g. 5 1/4" x 18", 1 3/4" x 11 7/8"
    const fracMatch = /x\s*(\d+)\s+(\d+)\/(\d+)\s*"/i.exec(desc);
    if (fracMatch) {
      return Number(fracMatch[1]) + Number(fracMatch[2]) / Number(fracMatch[3]);
    }
    const numMatch = /x\s*(\d+(?:\.\d+)?)\s*"?/i.exec(desc);
    if (numMatch) {
      const val = Number(numMatch[1]);
      // Nominal dimensional lumber check (e.g., 2x10, 2x12, 2x8, 2x6)
      if (/\b2\s*x\s*\d+\b/i.test(desc)) {
        const map: Record<number, number> = { 4: 3.5, 6: 5.5, 8: 7.25, 10: 9.25, 12: 11.25 };
        return map[val] ?? val;
      }
      return val;
    }
    return null;
  };

  const activeHeaderDesc =
    result.kind === 'OK' || result.kind === 'ENGINEERED_OK' ? result.description : '';
  const headerDepthIn = activeHeaderDesc ? parseHeaderDepthIn(activeHeaderDesc) : null;
  const doubleTopPlateIn = 3; // 2x bottom plate already accounted for in RO; double top plate = 3"
  const availableHeaderSpaceIn =
    floorToFloorFt > 0 ? floorToFloorFt * 12 - openingHeightIn - doubleTopPlateIn : null;
  const headerShortByIn =
    headerDepthIn !== null && availableHeaderSpaceIn !== null
      ? headerDepthIn - availableHeaderSpaceIn
      : null;
  const headerDoesNotFit = headerShortByIn !== null && headerShortByIn > 0.01;

  const handleAdd = () => {
    const cleanLevel = level.trim();
    const cleanMark = mark.trim() || suggestedMark;
    const cleanQty = Number.isFinite(qty) && qty >= 1 ? Math.floor(qty) : 1;
    onAddToReport({
      level: cleanLevel,
      mark: cleanMark,
      qty: cleanQty,
      exposure,
      span_ft: spanFt,
      roof_trib_ft: roofTribFt,
      floor_trib_ft: floorTribFt,
      roof_snow: activeSnow,
      wall_height_ft: wallHeightFt,
      opening_height_in: openingHeightIn,
      snowType,
      note: note.trim(),
    });
    setCustomMark(null);
    setNote('');
    setQty(1);
    setAddedToast(
      `Added ${cleanLevel ? `${cleanLevel} / ` : ''}${cleanMark} to report (${items.length + 1} page${items.length + 1 === 1 ? '' : 's'} ready)`
    );
    spanSelectRef.current?.focus();
  };

  const handleRapidKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAdd();
    }
  };

  const evaluatedItems = useMemo(
    () =>
      sortItemsByLevel(items).map((item, idx) => ({
        item,
        pageNumber: idx + 1,
        res: resolveHeader({
          exposure: item.exposure,
          span_ft: item.span_ft,
          roof_trib_ft: item.roof_trib_ft,
          floor_trib_ft: item.floor_trib_ft,
          roof_snow: item.roof_snow,
          wall_height_ft: item.wall_height_ft ?? 0,
          opening_height_in: item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN,
        }),
      })),
    [items]
  );

  const statusCounts = useMemo(() => {
    let ok = 0;
    let eng = 0;
    let action = 0;
    for (const entry of evaluatedItems) {
      if (entry.res.kind === 'OK') ok += 1;
      else if (entry.res.kind === 'ENGINEERED_OK') eng += 1;
      else action += 1;
    }
    return { total: evaluatedItems.length, ok, eng, action };
  }, [evaluatedItems]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'ALL') return evaluatedItems;
    if (statusFilter === 'OK') return evaluatedItems.filter((e) => e.res.kind === 'OK');
    if (statusFilter === 'ENGINEERED')
      return evaluatedItems.filter((e) => e.res.kind === 'ENGINEERED_OK');
    return evaluatedItems.filter(
      (e) =>
        e.res.kind === 'ENGINEERING_REQUIRED' ||
        e.res.kind === 'ENGINEERED_EXCEEDED' ||
        e.res.kind === 'NOT_FOUND'
    );
  }, [evaluatedItems, statusFilter]);

  const projectState: ProjectState = { project, items };
  const hasProjectLabel = project.projectNumber.trim() || project.name.trim();

  const cardStatusClass =
    result.kind === 'ENGINEERING_REQUIRED' || result.kind === 'ENGINEERED_EXCEEDED'
      ? 'status-eng'
      : result.kind === 'NOT_FOUND'
        ? 'status-missing'
        : 'status-ok';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* One-time project summary strip */}
      <div className="project-strip">
        <div className="project-strip-info">
          <div className="project-strip-title">
            {hasProjectLabel
              ? `${project.projectNumber ? `${project.projectNumber} — ` : ''}${project.name || 'Untitled Project'}`
              : 'No Project Number / Name set yet'}
          </div>
          <div className="project-strip-meta">
            <span>
              <Flame size={13} /> Heated Snow: <strong>{project.heatedSnow} psf</strong>
            </span>
            <span>
              <Snowflake size={13} /> Unheated Snow: <strong>{project.unheatedSnow} psf</strong>
            </span>
            <span>
              Project Exposure: <strong>{project.defaultExposure}</strong>
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onEditSetup}>
          <Settings2 size={14} />
          Edit Project Setup
        </button>
      </div>

      {/* Uploaded DXF Plan with clickable HB marks (Active highlighted in Orange) */}
      {dxfPlans && Object.keys(dxfPlans).length > 0 && (
        <HeaderPlanDiagram
          level={level}
          levelPlans={dxfPlans}
          activeMark={mark}
          onSelectOpening={(m, sp, lvl) => {
            setLevel(lvl);
            setCustomMark(m);
            onChangeSpan(sp);
          }}
        />
      )}

      {/* Main desktop 2-column sizing workspace */}
      <div className="calculator-grid">
        <section className="panel" aria-labelledby="sizing-inputs-heading">
          <div className="panel-header">
            <h2 id="sizing-inputs-heading" className="panel-title">
              Step 2 — Size a Header
            </h2>
            <span className="field-hint">Press Enter to add</span>
          </div>

          <div className="panel-body field-stack" onKeyDown={handleRapidKeyDown}>
            <div className="sizing-row-inline sizing-row-level">
              <div className="field-group" style={{ flex: 1.15 }}>
                <label htmlFor="calc-level" className="field-label">
                  Level
                </label>
                <select
                  id="calc-level"
                  className="select-input"
                  value={level}
                  onChange={(e) => {
                    setLevel(e.target.value);
                    setCustomMark(null);
                  }}
                >
                  {allowedLevels.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group" style={{ flex: 0.9 }}>
                <label htmlFor="calc-mark" className="field-label">
                  Header Mark
                </label>
                <input
                  id="calc-mark"
                  type="text"
                  className="text-input mono"
                  value={mark}
                  onChange={(e) => setCustomMark(e.target.value)}
                  placeholder={suggestedMark}
                />
              </div>

              <div className="field-group" style={{ width: '74px' }}>
                <label htmlFor="calc-qty" className="field-label">
                  Qty
                </label>
                <input
                  id="calc-qty"
                  type="number"
                  min={1}
                  step={1}
                  className="number-input mono"
                  value={qty}
                  onChange={(e) => setQty(Number.parseInt(e.target.value, 10) || 1)}
                />
              </div>
            </div>

            <div className="setup-grid-3">
              <div className="field-group">
                <label htmlFor="calc-span" className="field-label">
                  Header Span (ft)
                </label>
                <select
                  ref={spanSelectRef}
                  id="calc-span"
                  className="select-input mono select-lg"
                  value={spanFt}
                  onChange={(e) => onChangeSpan(Number.parseInt(e.target.value, 10))}
                >
                  {SPAN_OPTIONS.map((val) => (
                    <option key={val} value={val}>
                      {val} ft
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="calc-opening-height" className="field-label">
                  Opening Height (RO)
                </label>
                <select
                  id="calc-opening-height"
                  className="select-input mono select-lg"
                  value={openingHeightIn}
                  onChange={(e) => setOpeningHeightIn(Number.parseInt(e.target.value, 10))}
                >
                  {OPENING_HEIGHT_OPTIONS.map((opt) => (
                    <option key={opt.valueIn} value={opt.valueIn}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="calc-f2f" className="field-label">
                  Floor-to-Floor (ft)
                </label>
                <select
                  id="calc-f2f"
                  className="select-input mono select-lg"
                  value={floorToFloorFt}
                  onChange={(e) => setFloorToFloorFt(Number.parseInt(e.target.value, 10))}
                >
                  {[8, 9, 10, 11, 12, 14, 16, 18, 20].map((v) => (
                    <option key={v} value={v}>
                      {v} ft
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field-group">
              <span className="field-label">Roof Snow Load Type</span>
              <div className="snow-toggle-grid" role="radiogroup" aria-label="Roof snow load type">
                <button
                  type="button"
                  id="btn-snow-heated"
                  role="radio"
                  aria-checked={snowType === 'heated'}
                  className={`snow-toggle-btn heated ${snowType === 'heated' ? 'active' : ''}`}
                  onClick={() => onChangeSnowType('heated')}
                >
                  <Flame size={18} />
                  <div>
                    <div className="snow-toggle-title">Heated Roof</div>
                    <div className="snow-toggle-val">{project.heatedSnow} psf</div>
                  </div>
                </button>

                <button
                  type="button"
                  id="btn-snow-unheated"
                  role="radio"
                  aria-checked={snowType === 'unheated'}
                  className={`snow-toggle-btn unheated ${snowType === 'unheated' ? 'active' : ''}`}
                  onClick={() => onChangeSnowType('unheated')}
                >
                  <Snowflake size={18} />
                  <div>
                    <div className="snow-toggle-title">Unheated Roof</div>
                    <div className="snow-toggle-val">{project.unheatedSnow} psf</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Per-header tributaries directly visible on Step 2 */}
            <div className="setup-grid-3">
              <div className="field-group">
                <label htmlFor="calc-roof-trib" className="field-label">
                  Roof Trib (ft)
                </label>
                <select
                  id="calc-roof-trib"
                  className="select-input mono"
                  value={roofTribFt}
                  onChange={(e) => setRoofTribFt(Number.parseInt(e.target.value, 10))}
                >
                  {ROOF_TRIB_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v} ft
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="calc-floor-trib" className="field-label">
                  Floor Trib (ft)
                </label>
                <select
                  id="calc-floor-trib"
                  className="select-input mono"
                  value={floorTribFt}
                  onChange={(e) => setFloorTribFt(Number.parseInt(e.target.value, 10))}
                >
                  {FLOOR_TRIB_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v} ft
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="calc-wall-height" className="field-label">
                  Wall Ht ({WALL_DEAD_PSF} psf)
                </label>
                <select
                  id="calc-wall-height"
                  className="select-input mono"
                  value={wallHeightFt}
                  onChange={(e) => setWallHeightFt(Number.parseInt(e.target.value, 10))}
                >
                  {WALL_HEIGHT_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v === 0 ? '0 ft' : `${v} ft`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="calc-note" className="field-label">
                Note <span className="field-hint">(optional)</span>
              </label>
              <input
                id="calc-note"
                type="text"
                className="text-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Great room slider"
              />
            </div>
          </div>
        </section>

        <section
          className={`result-card ${cardStatusClass}`}
          aria-live="polite"
          aria-label="Header design result"
        >
          <div className="result-top">
            {result.kind === 'OK' && (
              <span className="status-pill ok">
                <CheckCircle2 size={14} />
                Schedule Match
              </span>
            )}
            {result.kind === 'ENGINEERED_OK' && (
              <span
                className="status-pill ok"
                style={{ background: '#e9f1f6', color: '#1e4d6b', borderColor: '#b7d5e8' }}
              >
                <CheckCircle2 size={14} />
                Engineered NDS ({result.material}) — PE Review
              </span>
            )}
            {(result.kind === 'ENGINEERING_REQUIRED' || result.kind === 'ENGINEERED_EXCEEDED') && (
              <span className="status-pill eng">
                <AlertTriangle size={14} />
                {result.kind === 'ENGINEERED_EXCEEDED'
                  ? 'Exceeds Catalog — Custom PE'
                  : 'Engineering Required'}
              </span>
            )}
            {result.kind === 'NOT_FOUND' && (
              <span className="status-pill missing">
                <HelpCircle size={14} />
                Not in Schedule
              </span>
            )}

            <span className="source-row-tag">
              {result.kind === 'OK' || result.kind === 'ENGINEERING_REQUIRED'
                ? `Excel source_row: ${result.sourceRow}`
                : result.kind === 'ENGINEERED_OK' || result.kind === 'ENGINEERED_EXCEEDED'
                  ? 'NDS-2018 ASD (2-ply first)'
                  : 'Excel source_row: —'}
            </span>
          </div>

          <div className="result-body">
            {result.kind === 'OK' && (
              <>
                <div>
                  <div className="result-primary-label">Header (as written in Excel schedule)</div>
                  <div className="result-header-value" id="result-header-description">
                    {result.description}
                  </div>
                </div>

                {headerDoesNotFit && headerDepthIn !== null && availableHeaderSpaceIn !== null && headerShortByIn !== null && (
                  <div
                    role="alert"
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--danger-bg)',
                      border: '1px solid var(--danger-border)',
                      color: 'var(--danger)',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                    }}
                  >
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>
                      Header does NOT fit in {floorToFloorFt}′-0″ floor-to-floor wall! A {headerDepthIn.toFixed(1)}″ deep header
                      plus {formatFeetInches(openingHeightIn)} RO and 3″ double top plate requires{' '}
                      {formatFeetInches(openingHeightIn + headerDepthIn + doubleTopPlateIn)} — only{' '}
                      {availableHeaderSpaceIn.toFixed(1)}″ available above opening (short by{' '}
                      {headerShortByIn.toFixed(1)}″). Reduce RO, increase floor-to-floor height, or use a shallower header / flush beam.
                    </span>
                  </div>
                )}

                <HeaderDiagram
                  mark={mark}
                  spanFt={spanFt}
                  openingHeightIn={openingHeightIn}
                  trimmerCutIn={trimmerCutLengthIn}
                  kingCutIn={kingStudCutLengthIn}
                  floorToFloorFt={floorToFloorFt}
                  headerLabel={result.description}
                  trimmers={result.trimmers}
                  kingStuds={result.kingStuds}
                  status={headerDoesNotFit ? 'eng' : 'ok'}
                />

                <div className="metrics-grid metrics-grid-2">
                  <div className="metric-box">
                    <div className="metric-label">Trimmers (ea side)</div>
                    <div className="metric-value" id="result-trimmers">
                      {result.trimmers}
                    </div>
                    <div className="metric-sub" id="result-trimmer-length">
                      Cut: {formatFeetInches(trimmerCutLengthIn)}
                    </div>
                  </div>

                  <div className="metric-box">
                    <div className="metric-label">King Studs (ea side)</div>
                    <div className="metric-value" id="result-kings">
                      {result.kingStuds}
                    </div>
                    <div className="metric-sub">
                      Cut: {formatFeetInches(kingStudCutLengthIn)}
                    </div>
                  </div>
                </div>
              </>
            )}

            {result.kind === 'ENGINEERING_REQUIRED' && (
              <>
                <div>
                  <div className="result-primary-label">Prescriptive Status</div>
                  <div className="result-alert-title" id="result-eng-message">
                    {result.message}
                  </div>
                  <p className="result-alert-note">
                    No header size, member count, or trimmer count is prescribed for this load case.
                    Submit this opening to a licensed structural engineer.
                  </p>
                </div>

                <div className="metrics-grid">
                  <div className="metric-box">
                    <div className="metric-label">Header / Members</div>
                    <div className="metric-value" style={{ color: 'var(--danger)' }}>
                      —
                    </div>
                    <div className="metric-sub">Requires engineering</div>
                  </div>

                  <div className="metric-box">
                    <div className="metric-label">Trimmer Cut Length</div>
                    <div className="metric-value" style={{ fontSize: '1.3rem' }}>
                      {formatFeetInches(trimmerCutLengthIn)}
                    </div>
                    <div className="metric-sub">{trimmerCutLengthIn}&quot; (RO − 1.5&quot; plate)</div>
                  </div>

                  <div className="metric-box">
                    <div className="metric-label">King Studs (Exp {result.exposure})</div>
                    <div className="metric-value" id="result-kings">
                      {result.kingStuds}
                    </div>
                    <div className="metric-sub">Reference only</div>
                  </div>
                </div>
              </>
            )}

            {result.kind === 'ENGINEERED_OK' && (
              <>
                <div>
                  <div className="result-primary-label">
                    Preliminary Engineered Header ({result.fallbackCheckOrder})
                  </div>
                  <div className="result-header-value" id="result-header-description">
                    {result.description}
                  </div>
                </div>

                <div className="metrics-grid metrics-grid-2">
                  <div className="metric-box">
                    <div className="metric-label">Trimmers (ea side)</div>
                    <div className="metric-value" id="result-trimmers">
                      {result.trimmers}
                    </div>
                    <div className="metric-sub" id="result-trimmer-length">
                      Cut: {formatFeetInches(result.loads.trimmerCutLengthIn)}
                    </div>
                    <div className="metric-sub">
                      Gov: {result.loads.trimmerGoverningMode === 'buckling'
                        ? `NDS buckling (Cp=${result.loads.trimmerCp.toFixed(2)})`
                        : `bearing 405 psi (${result.loads.bearingLengthIn.toFixed(1)}" brg)`}
                    </div>
                  </div>

                  <div className="metric-box">
                    <div className="metric-label">King Studs (ea side)</div>
                    <div className="metric-value" id="result-kings">
                      {result.kingStuds}
                    </div>
                    {result.exposureDWarning && (
                      <div className="metric-sub">Ref (Exp C min) — PE req’d</div>
                    )}
                  </div>
                </div>

                <div className="input-summary-strip" style={{ gap: '6px 14px' }}>
                  <span>
                    B/V Combo: {result.loads.governingComboLabel} (CD={result.loads.governingCd})
                  </span>
                  <span>
                    R={Math.round(result.loads.reactionLbs).toLocaleString()} lb (
                    {result.loads.reactionComboLabel})
                  </span>
                  {result.wallHeightFt > 0 && (
                    <span>
                      Wall Dead: +{Math.round(result.loads.wWallPlf)} plf ({result.wallHeightFt} ft ×{' '}
                      {WALL_DEAD_PSF} psf)
                    </span>
                  )}
                  <span>Bending: {(result.loads.bendingUtil * 100).toFixed(0)}%</span>
                  <span>Shear: {(result.loads.shearUtil * 100).toFixed(0)}%</span>
                  <span>Roof/Snow Defl: {(result.loads.snowDeflUtil * 100).toFixed(0)}%</span>
                  <span>Total Defl: {(result.loads.totalDeflUtil * 100).toFixed(0)}%</span>
                  <span>Bearing: {(result.loads.bearingUtil * 100).toFixed(0)}%</span>
                  <span>Buckling: {(result.loads.trimmerBucklingUtil * 100).toFixed(0)}%</span>
                </div>

                {result.exposureDWarning && (
                  <p className="field-hint" style={{ marginTop: '-6px', color: 'var(--danger)', fontWeight: 600 }}>
                    Wind Exposure D is not in prescriptive IRC Table R602.7.5. King stud count shown
                    uses Exposure C as a minimum reference baseline only — PE wind verification is
                    required.
                  </p>
                )}

                {result.loads.beamStabilityWarning && (
                  <p className="field-hint" style={{ marginTop: '-8px', color: 'var(--warn)', fontWeight: 600 }}>
                    Lateral Support Note (NDS 3.3.3): d/b ratio ={' '}
                    {result.loads.depthToWidthRatio.toFixed(2)} (&gt; 4.0). Provide continuous
                    lateral bracing along the compression edge.
                  </p>
                )}

                <p className="field-hint" style={{ marginTop: '-10px' }}>
                  Roof live <code>Lr = 20 psf</code> checked non-concurrent with snow{' '}
                  <code>S = {result.roofSnowPsf} psf</code> (ASCE 7 ASD 2.4.1). Shear checked
                  conservatively at support (<code>V = R</code>). Trimmer cut length = RO −{' '}
                  <code>1.5&quot;</code> single bottom plate.{' '}
                  {result.wallHeightFt > 0 && (
                    <>
                      2x6 wall dead = <code>15 psf</code> (conservative vs. ASCE 7 C3.1-1a
                      ~11–12 psf).{' '}
                    </>
                  )}
                  {result.note}
                </p>
              </>
            )}

            {result.kind === 'ENGINEERED_EXCEEDED' && (
              <>
                <div>
                  <div className="result-primary-label">Engineered Status</div>
                  <div className="result-alert-title" id="result-eng-message">
                    {result.description}
                  </div>
                  <p className="result-alert-note">{result.note}</p>
                </div>

                <div className="metrics-grid">
                  <div className="metric-box">
                    <div className="metric-label">End Reaction</div>
                    <div
                      className="metric-value"
                      style={{ fontSize: '1.35rem', color: 'var(--danger)' }}
                    >
                      {Math.round(result.loads.reactionLbs).toLocaleString()} lb
                    </div>
                    <div className="metric-sub">Governing: {result.loads.reactionComboLabel}</div>
                  </div>
                  <div className="metric-box">
                    <div className="metric-label">Trimmer Cut Length</div>
                    <div className="metric-value" style={{ fontSize: '1.3rem' }}>
                      {formatFeetInches(result.loads.trimmerCutLengthIn)}
                    </div>
                    <div className="metric-sub">Custom PE design</div>
                  </div>
                  <div className="metric-box">
                    <div className="metric-label">King Studs (Exp {result.exposure})</div>
                    <div className="metric-value">{result.kingStuds}</div>
                    <div className="metric-sub">Reference only (R602.7.5)</div>
                  </div>
                </div>
              </>
            )}

            {result.kind === 'NOT_FOUND' && (
              <div>
                <div className="result-primary-label">Lookup Status</div>
                <div className="result-missing-title" id="result-not-found-message">
                  {result.message}
                </div>
                <p className="result-alert-note">
                  This exact combination does not exist in <code>header_table.csv</code>. No
                  nearest row is substituted.
                </p>
              </div>
            )}

            <div className="result-actions">
              <button
                type="button"
                id="btn-add-to-report"
                className="btn btn-primary btn-lg"
                onClick={handleAdd}
              >
                <Plus size={18} />
                Add Calc to Report ({mark})
              </button>

              {addedToast && (
                <span className="feedback-toast" role="status">
                  {addedToast}
                </span>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Live Report Queue & One-Click Full Multi-Page PDF */}
      <section className="panel" aria-labelledby="report-queue-heading">
        <div className="panel-header">
          <div>
            <h2 id="report-queue-heading" className="panel-title">
              Report Builder — {items.length} Page{items.length === 1 ? '' : 's'} Ready
            </h2>
            <p className="field-hint">
              Each header added creates 1 full calculation sheet page in the PDF report
              {items.length > 0 ? ` (${items.length} headers = ${items.length}-page PDF).` : '.'}
            </p>
          </div>

          <div className="export-toolbar">
            <button
              type="button"
              id="btn-download-full-pdf"
              className="btn btn-primary"
              disabled={items.length === 0}
              onClick={() => downloadFullReportPdf(projectState)}
            >
              <FileDown size={16} />
              Download Full PDF ({items.length} {items.length === 1 ? 'Page' : 'Pages'})
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={items.length === 0}
              onClick={() => downloadSchedulePdf(projectState)}
            >
              Summary PDF
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={items.length === 0}
              onClick={() => downloadScheduleCsv(projectState)}
            >
              <FileSpreadsheet size={15} />
              CSV
            </button>
            {items.length > 0 && (
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                onClick={() => {
                  if (window.confirm('Clear all headers from the report queue?')) {
                    onClearAll();
                  }
                }}
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {items.length > 0 && (
          <div className="status-filter-bar" role="group" aria-label="Filter report by status">
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ALL')}
            >
              All ({statusCounts.total})
            </button>
            <button
              type="button"
              className={`filter-pill ok ${statusFilter === 'OK' ? 'active' : ''}`}
              onClick={() => setStatusFilter('OK')}
            >
              Table OK ({statusCounts.ok})
            </button>
            <button
              type="button"
              className={`filter-pill eng-ok ${statusFilter === 'ENGINEERED' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ENGINEERED')}
            >
              Engineered NDS ({statusCounts.eng})
            </button>
            <button
              type="button"
              className={`filter-pill action ${statusFilter === 'ACTION' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ACTION')}
            >
              Action Required ({statusCounts.action})
            </button>
          </div>
        )}

        {items.length === 0 ? (
          <div className="empty-state">
            <p>
              Enter header span, opening height, and tributaries above, then press{' '}
              <strong>Enter</strong> (or click <strong>Add Calc to Report</strong>) to build your
              multi-page PDF report.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="center-cell">Page</th>
                  <th>Level</th>
                  <th>Mark</th>
                  <th className="center-cell">Qty</th>
                  <th className="num-cell">Span</th>
                  <th className="center-cell">RO Ht</th>
                  <th className="center-cell">Trimmer Cut</th>
                  <th className="center-cell">Trib (R/F/W)</th>
                  <th className="num-cell">Snow</th>
                  <th className="center-cell">Exp</th>
                  <th>Header (description)</th>
                  <th className="center-cell">Trim</th>
                  <th className="center-cell">Kings</th>
                  <th className="center-cell">Basis</th>
                  <th className="center-cell">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(({ item, pageNumber, res }) => {
                  const roIn = item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN;
                  const cutIn = computeTrimmerCutLengthIn(roIn);
                  const rowClass =
                    res.kind === 'ENGINEERING_REQUIRED' || res.kind === 'ENGINEERED_EXCEEDED'
                      ? 'row-eng'
                      : res.kind === 'NOT_FOUND'
                        ? 'row-missing'
                        : '';
                  return (
                    <tr key={item.id} className={rowClass}>
                      <td className="center-cell mono-cell" style={{ color: 'var(--ink-muted)' }}>
                        p.{pageNumber}
                      </td>
                      <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>
                        {item.level?.trim() || '—'}
                      </td>
                      <td className="mono-cell" style={{ fontWeight: 700 }}>
                        {item.mark}
                      </td>
                      <td className="center-cell mono-cell">{item.qty}</td>
                      <td className="num-cell">{item.span_ft}′</td>
                      <td className="center-cell mono-cell">{formatFeetInches(roIn)}</td>
                      <td className="center-cell mono-cell">{formatFeetInches(cutIn)}</td>
                      <td className="center-cell mono-cell" style={{ fontSize: '0.78rem' }}>
                        {item.roof_trib_ft}/{item.floor_trib_ft}/{item.wall_height_ft ?? 0}
                      </td>
                      <td className="num-cell">{item.roof_snow}</td>
                      <td className="center-cell mono-cell">{item.exposure}</td>
                      <td
                        className={
                          res.kind === 'OK' || res.kind === 'ENGINEERED_OK' ? 'mono-cell' : ''
                        }
                      >
                        {res.kind === 'OK' || res.kind === 'ENGINEERED_OK' ? (
                          res.description
                        ) : (
                          <strong>
                            {res.kind === 'ENGINEERING_REQUIRED'
                              ? 'Engineering required'
                              : res.kind === 'ENGINEERED_EXCEEDED'
                                ? 'Exceeds PSL — Custom PE'
                                : 'Not in schedule'}
                          </strong>
                        )}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'OK' || res.kind === 'ENGINEERED_OK' ? res.trimmers : '—'}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'OK' || res.kind === 'ENGINEERED_OK'
                          ? res.kingStuds
                          : res.kind === 'ENGINEERING_REQUIRED' ||
                              res.kind === 'ENGINEERED_EXCEEDED'
                            ? `${res.kingStuds} (ref)`
                            : '—'}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'OK' || res.kind === 'ENGINEERING_REQUIRED'
                          ? `R${res.sourceRow}`
                          : res.kind === 'ENGINEERED_OK' || res.kind === 'ENGINEERED_EXCEEDED'
                            ? 'NDS'
                            : '—'}
                      </td>
                      <td className="center-cell">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            onClick={() => onDuplicateItem(item.id)}
                            title={`Duplicate ${item.mark}`}
                            aria-label={`Duplicate ${item.mark}`}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-icon"
                            onClick={() => onDeleteItem(item.id)}
                            title={`Delete ${item.mark}`}
                            aria-label={`Delete ${item.mark}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
