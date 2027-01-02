import { useState } from 'react';
import { BookOpen, FileUp, Shield, Snowflake } from 'lucide-react';
import { DxfImportModal } from './DxfImportModal';
import {
  ASCE_LABELS,
  BUILDING_CODE_PRESETS,
  SDPWS_LABELS,
  STORY_OPTIONS,
} from '../lib/constants';
import { ALL_SNOW_OPTIONS } from '../lib/header/constants';
import type {
  BuildingCodeEdition,
  LateralProjectState,
  StoryCount,
} from '../lib/types';
import type { AnalyzedDxfPlan } from '../lib/dxf';
import type { ScheduleItem } from '../lib/header/types';

interface ProjectSetupViewProps {
  state: LateralProjectState;
  windPressurePsf: number;
  sgFactor: number;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
  onHeadersDetected?: (
    headers: ScheduleItem[],
    levelPlans?: Partial<Record<import('../lib/types').StoryLevel, AnalyzedDxfPlan>>
  ) => void;
  onNext: () => void;
}

export function ProjectSetupView({
  state,
  onChange,
  onHeadersDetected,
  onNext,
}: ProjectSetupViewProps) {
  const { project } = state;
  const [showDxfModal, setShowDxfModal] = useState(false);
  const [dxfSummary, setDxfSummary] = useState<string | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel" aria-labelledby="setup-heading">
        <div className="panel-header">
          <div>
            <h2 id="setup-heading" className="panel-title">
              Step 1 — Project Details &amp; DXF Plans
            </h2>
            <p className="field-hint">
              Enter only basic project info and optionally upload DXF floor plans. All wind, seismic,
              and header-specific inputs live inside their respective design modules.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="btn-import-dxf"
              className="btn btn-primary btn-sm"
              onClick={() => setShowDxfModal(true)}
            >
              <FileUp size={14} /> Upload DXF Plans
            </button>
          </div>
        </div>

        <div className="panel-body">
          {dxfSummary && (
            <div className="workspace-toast ok" role="status">
              {dxfSummary}
            </div>
          )}

          {/* 1. Project Information */}
          <div>
            <h3 className="section-title">1. Project Number &amp; Details</h3>
            <div className="grid-4">
              <div className="field-group">
                <label htmlFor="proj-num" className="field-label">
                  Project Number
                </label>
                <input
                  id="proj-num"
                  className="text-input mono"
                  value={project.projectNumber}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, projectNumber: e.target.value },
                    }))
                  }
                  placeholder="260101"
                />
              </div>
              <div className="field-group">
                <label htmlFor="proj-name" className="field-label">
                  Project Name
                </label>
                <input
                  id="proj-name"
                  className="text-input"
                  value={project.name}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, name: e.target.value },
                    }))
                  }
                  placeholder="e.g., Aspen Ridge Residence"
                />
              </div>
              <div className="field-group">
                <label htmlFor="proj-addr" className="field-label">
                  Address
                </label>
                <input
                  id="proj-addr"
                  className="text-input"
                  value={project.address}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, address: e.target.value },
                    }))
                  }
                  placeholder="Street, City, State"
                />
              </div>
              <div className="field-group">
                <label htmlFor="proj-designer" className="field-label">
                  Designer
                </label>
                <input
                  id="proj-designer"
                  className="text-input"
                  value={project.designer}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, designer: e.target.value },
                    }))
                  }
                  placeholder="Engineer / Designer"
                />
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* 2. Building Code & Levels */}
          <div>
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <BookOpen size={16} /> 2. Building Code &amp; Levels
            </h3>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
              <div className="field-group" style={{ minWidth: 240, maxWidth: 300 }}>
                <label htmlFor="code-bldg" className="field-label">
                  IBC / IRC Edition
                </label>
                <select
                  id="code-bldg"
                  className="select-input"
                  value={project.buildingCode}
                  onChange={(e) => {
                    const nextCode = e.target.value as BuildingCodeEdition;
                    const preset = BUILDING_CODE_PRESETS[nextCode];
                    onChange((p) => ({
                      ...p,
                      project: {
                        ...p.project,
                        buildingCode: nextCode,
                        asceEdition: preset.asce,
                        sdpwsEdition: preset.sdpws,
                      },
                    }));
                  }}
                >
                  {(Object.keys(BUILDING_CODE_PRESETS) as BuildingCodeEdition[]).map((k) => (
                    <option key={k} value={k}>
                      {BUILDING_CODE_PRESETS[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group" style={{ minWidth: 180, maxWidth: 220 }}>
                <label htmlFor="setup-levels" className="field-label">
                  Number of Levels
                </label>
                <select
                  id="setup-levels"
                  className="select-input"
                  value={state.seismic.stories}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: {
                        ...p.seismic,
                        stories: e.target.value as StoryCount,
                      },
                    }))
                  }
                >
                  {STORY_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, paddingBottom: 4 }}>
                <span className="data-version-tag">{ASCE_LABELS[project.asceEdition].label}</span>
                <span className="data-version-tag">{SDPWS_LABELS[project.sdpwsEdition].label}</span>
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* 3. Snow Loads (shared across Lateral & Header modules) */}
          <div>
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Snowflake size={16} /> 3. Snow Loads
            </h3>
            <div className="grid-3" style={{ maxWidth: 720 }}>
              <div className="field-group">
                <label htmlFor="setup-ground-snow" className="field-label">
                  Ground Snow (p<sub>g</sub>, psf)
                </label>
                <input
                  id="setup-ground-snow"
                  type="number"
                  min={0}
                  step={5}
                  className="text-input mono"
                  value={state.seismic.baseSnowPsf}
                  onChange={(e) => {
                    const nextGround = Math.max(0, Number(e.target.value) || 0);
                    onChange((p) => ({
                      ...p,
                      seismic: { ...p.seismic, baseSnowPsf: nextGround },
                    }));
                  }}
                />
              </div>
              <div className="field-group">
                <label htmlFor="setup-heated-snow" className="field-label">
                  Heated Roof Snow (psf)
                </label>
                <select
                  id="setup-heated-snow"
                  className="select-input mono"
                  value={
                    project.heatedSnowPsf ??
                    Math.min(150, Math.max(0, Math.round(state.seismic.baseSnowPsf / 10) * 10))
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, heatedSnowPsf: val },
                    }));
                  }}
                >
                  {ALL_SNOW_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v} psf
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="setup-unheated-snow" className="field-label">
                  Unheated Roof Snow (psf)
                </label>
                <select
                  id="setup-unheated-snow"
                  className="select-input mono"
                  value={
                    project.unheatedSnowPsf ??
                    Math.min(150, Math.max(0, Math.round(state.seismic.baseSnowPsf / 10) * 10))
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, unheatedSnowPsf: val },
                    }));
                  }}
                >
                  {ALL_SNOW_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v} psf
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 6 }}>
            <button type="button" className="btn btn-primary" onClick={onNext}>
              <Shield size={15} />
              Choose Structural Design (Lateral / Header) →
            </button>
          </div>
        </div>
      </section>

      {showDxfModal && (
        <DxfImportModal
          state={state}
          onClose={() => setShowDxfModal(false)}
          onApply={(res) => {
            onChange(() => res.nextState);
            if (onHeadersDetected && (res.detectedHeaders.length > 0 || res.levelPlans)) {
              onHeadersDetected(res.detectedHeaders, res.levelPlans);
            }
            setShowDxfModal(false);
            setDxfSummary(
              `Imported ${res.importedGridCount} grid line${res.importedGridCount === 1 ? '' : 's'} (${res.passingCount} PASS, ${res.failingCount} review)${res.deadLoadSummary ? ` · Wall DL: ${res.deadLoadSummary}` : ''}${res.detectedHeaders.length > 0 ? ` · ${res.detectedHeaders.length} opening${res.detectedHeaders.length === 1 ? '' : 's'} ready for Header Calcs` : ''}.`
            );
          }}
        />
      )}
    </div>
  );
}
