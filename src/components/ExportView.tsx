import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FolderArchive,
  Printer,
  Table2,
} from 'lucide-react';
import { BUILDING_CODE_PRESETS, getDesignCriteria } from '../lib/constants';
import {
  calcGridLine,
  calcLrp,
  type SeismicResult,
  type ShearCapacityTableResult,
  type WindResult,
} from '../lib/calculations';
import { downloadCalloutDxf } from '../lib/dxf';
import { downloadFullLateralPdf, downloadSchedulesPdf, downloadSummaryCsv } from '../lib/export';
import { exportAllRecentProjectsJson } from '../lib/storage';
import type { LateralProjectState } from '../lib/types';

interface ExportViewProps {
  state: LateralProjectState;
  windResult: WindResult;
  seismicResult: SeismicResult;
  caps: ShearCapacityTableResult;
  onReviewGrids?: () => void;
}

const fmt = (n: number, d = 0) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';

export function ExportView({ state, windResult, seismicResult, caps, onReviewGrids }: ExportViewProps) {
  const [copied, setCopied] = useState(false);
  const pageCount = state.gridLines.length > 0 ? 2 + state.gridLines.length : 1;
  const designCriteria = getDesignCriteria(
    state.project.buildingCode,
    state.project.asceEdition,
    state.project.sdpwsEdition
  );
  const bldgLabel = BUILDING_CODE_PRESETS[state.project.buildingCode]?.label ?? 'IBC 2021 / IRC 2021';

  const gridResults = state.gridLines.map((gl) => ({
    gl,
    r: calcGridLine(
      gl,
      windResult.designPressurePsf,
      seismicResult,
      caps,
      state.seismic.sds,
      state.seismic.sdc,
      state.project.sdpwsEdition,
      state.project.asceEdition,
      state.project.buildingCode
    ),
  }));
  const failingCount = gridResults.filter(
    ({ r }) => !r.windPass || !r.seismicPass || (!r.holdDown.notRequired && !r.holdDown.selectedModel)
  ).length;
  const warningCount = gridResults.reduce((acc, { r }) => acc + r.codeWarnings.length, 0);
  const allReady = gridResults.length > 0 && failingCount === 0;

  const handleCopyCallout = async () => {
    const header = `${state.project.projectNumber ? `${state.project.projectNumber} — ` : ''}${state.project.name || 'Lateral Calcs'} (${bldgLabel})`;
    const lines = gridResults.map(({ gl, r }) => {
      const tie = r.holdDown.selectedModel ?? (r.holdDown.notRequired ? 'No HDUE req’d' : 'EXCEEDS');
      const swList = [
        ...r.perfWalls.map((w, i) => `P${i + 1}:${w.swCode}`),
        ...r.segWalls.map((w, i) => `S${i + 1}:${w.swCode}`),
      ].join(', ');
      return `${gl.name} (${gl.story}): ${swList || 'No walls'} | W:${r.windPass ? 'PASS' : 'FAIL'}(${fmt(r.windDc, 2)}) E:${r.seismicPass ? 'PASS' : 'FAIL'}(${fmt(r.seismicDc, 2)}) | ${tie} | ${r.holdDown.anchorBoltCount}x ${r.holdDown.anchorBoltSize} AB @ ${fmt(r.holdDown.anchorBoltSpacingFt, 1)}' O.C.`;
    });
    const text = [header, ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // fallback ignored
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel no-print">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Export Report &amp; Schedule</h2>
            <p className="field-hint">
              Generates a {pageCount}-page engineering PDF ({bldgLabel} · Summary + Master Grid Plan + 1 sheet per grid line).
            </p>
          </div>
          <div className="export-toolbar" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => downloadFullLateralPdf(state)}
            >
              <FileDown size={16} />
              Full PDF Report ({pageCount} {pageCount === 1 ? 'Page' : 'Pages'})
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => downloadSchedulesPdf(state)}
              title="One-page sheet-ready SW, HDUE, Boundary Post & Anchor Bolt schedule"
            >
              <Table2 size={16} />
              Schedules PDF
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => downloadCalloutDxf(state)}
              title="Export DXF annotation overlay on layer S-LATERAL-CALLOUT"
            >
              <FileCode2 size={16} />
              Callout DXF
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleCopyCallout}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Copied!' : 'Copy Callout'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => downloadSummaryCsv(state)}
            >
              <FileSpreadsheet size={16} />
              CSV
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => exportAllRecentProjectsJson(state)}
              title="Backup current & all recent projects to a single JSON file"
            >
              <FolderArchive size={16} />
              Backup All
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
              <Printer size={16} />
              Print
            </button>
          </div>
        </div>
      </section>

      <div className={`readiness-bar no-print ${allReady ? 'ok' : 'warn'}`} role="status">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {allReady ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
          <span>
            {gridResults.length === 0
              ? 'No grid lines designed yet — add shear walls before exporting.'
              : failingCount === 0
                ? `All ${gridResults.length} grid line${gridResults.length === 1 ? '' : 's'} pass${warningCount > 0 ? ` · ${warningCount} code note${warningCount === 1 ? '' : 's'}` : ' — ready to export'}`
                : `${failingCount} failing grid line${failingCount === 1 ? '' : 's'}${warningCount > 0 ? ` · ${warningCount} code warning${warningCount === 1 ? '' : 's'}` : ''} — review before issuing`}
          </span>
        </div>
        {onReviewGrids && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onReviewGrids}
          >
            Review Grids <ArrowRight size={13} />
          </button>
        )}
      </div>

      <article className="print-sheet" aria-label="Printable lateral calculations summary">
        <header className="sheet-header">
          <div>
            <h2 className="sheet-title">LATERAL CALCULATIONS SUMMARY</h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
              {state.project.projectNumber} — {state.project.name || 'Untitled Project'}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
            <div>Date: {state.project.date}</div>
            <div>Wind ASD: {windResult.designPressurePsf.toFixed(2)} psf</div>
          </div>
        </header>

        <div className="sheet-meta-grid">
          <div className="sheet-block">
            <h4>Project &amp; Load Basis</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: '0.82rem' }}>
              <div><strong>Address:</strong> {state.project.address || '—'}</div>
              <div><strong>Designer:</strong> {state.project.designer || '—'}</div>
              <div>
                <strong>Wind:</strong> V = {state.wind.windSpeedMph} mph, Exp {state.wind.exposure},{' '}
                {state.wind.enclosure}, Zone {state.wind.zone}
              </div>
              <div>
                <strong>Seismic:</strong> SDC {state.seismic.sdc}, {state.seismic.stories}, Sds ={' '}
                {state.seismic.sds}g, R = {seismicResult.responseModR}
              </div>
              <div>
                <strong>Framing SG:</strong> {state.shearConfig.specificGravity} (Factor ={' '}
                {caps.sgFactor.toFixed(2)})
              </div>
            </div>
          </div>
          <div className="sheet-block">
            <h4>Design Criteria</h4>
            <ul>
              {designCriteria.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Grid Line</th>
                <th>Method</th>
                <th>Story</th>
                <th className="num">Fwind (lb)</th>
                <th className="num">Cap W (lb)</th>
                <th className="center">Wind</th>
                <th className="num">Fseis (lb)</th>
                <th className="num">Cap E (lb)</th>
                <th className="center">Seismic</th>
                <th className="num">T (lb)</th>
                <th>Hold-Down / Strap</th>
              </tr>
            </thead>
            <tbody>
              {state.gridLines.map((gl) => {
                const r = calcGridLine(
                  gl,
                  windResult.designPressurePsf,
                  seismicResult,
                  caps,
                  state.seismic.sds,
                  state.seismic.sdc,
                  state.project.sdpwsEdition,
                  state.project.asceEdition,
                  state.project.buildingCode
                );
                return (
                  <tr key={gl.id}>
                    <td><strong>{gl.name}</strong></td>
                    <td>{r.effectiveMethod === 'NONE' ? '—' : r.effectiveMethod}</td>
                    <td>{gl.story}</td>
                    <td className="num">{fmt(r.windForceLb)}</td>
                    <td className="num">{fmt(r.windCapacityLb)}</td>
                    <td className="center">
                      <span className={`status-badge ${r.windPass ? 'ok' : 'fail'}`}>
                        {r.windPass ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="num">{fmt(r.seismicForceLb)}</td>
                    <td className="num">{fmt(r.seismicCapacityLb)}</td>
                    <td className="center">
                      <span className={`status-badge ${r.seismicPass ? 'ok' : 'fail'}`}>
                        {r.seismicPass ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="num">{fmt(r.holdDown.tensionForceTLb)}</td>
                    <td style={{ fontSize: '0.76rem' }}>
                      {r.holdDown.selectedModel
                        ? `${r.holdDown.selectedModel}${r.wallHoldDowns.length > 1 && r.holdDown.governingLabel ? ` (${r.holdDown.governingLabel})` : ''}`
                        : r.holdDown.notRequired
                          ? 'None req’d'
                          : 'Exceeds'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {state.lrpItems.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>LRP Location</th>
                  <th>Trib (H×W)</th>
                  <th className="num">Fwind (lb)</th>
                  <th>Panel</th>
                  <th className="center">Sides</th>
                  <th className="num">Total Cap (lb)</th>
                  <th className="center">Status</th>
                </tr>
              </thead>
              <tbody>
                {state.lrpItems.map((it) => {
                  const r = calcLrp(it, windResult.designPressurePsf);
                  return (
                    <tr key={it.id}>
                      <td><strong>{it.location}</strong></td>
                      <td>{it.windHeightFt}&prime; × {it.windWidthFt}&prime;</td>
                      <td className="num">{fmt(r.windForceLb)}</td>
                      <td>{it.panelWidthIn}&quot; × {it.panelHeightFt}&prime; (×{it.panelCount})</td>
                      <td className="center">{it.bothSides ? 'Both' : 'One'}</td>
                      <td className="num">{fmt(r.totalCapacityLb)}</td>
                      <td className="center">
                        <span className={`status-badge ${r.pass ? 'ok' : 'fail'}`}>
                          {r.pass ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {onReviewGrids && (
        <div className="step-footer no-print">
          <button type="button" className="btn btn-secondary" onClick={onReviewGrids}>
            ← Back to Shear Walls
          </button>
        </div>
      )}
    </div>
  );
}
