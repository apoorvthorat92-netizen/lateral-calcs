import { useState } from 'react';
import { BookOpen, Compass, FileUp, Layers, Shield, Wind } from 'lucide-react';
import { DxfImportModal } from './DxfImportModal';
import {
  ASCE_LABELS,
  BUILDING_CODE_PRESETS,
  ENCLOSURE_OPTIONS,
  EXPOSURE_INFO,
  EXPOSURE_OPTIONS,
  RISK_CATEGORIES,
  RISK_INFO,
  SDC_OPTIONS,
  SDPWS_LABELS,
  SHEAR_WALL_SYSTEM_OPTIONS,
  SHEAR_WALL_SYSTEM_R,
  SOIL_OPTIONS,
  SPECIFIC_GRAVITY_PRESETS,
  STORY_OPTIONS,
  ZONE_INFO,
  ZONE_OPTIONS,
} from '../lib/constants';
import type {
  BuildingCodeEdition,
  EnclosureClass,
  HorizontalZone,
  LateralProjectState,
  RiskCategory,
  SeismicDesignCategory,
  ShearWallSystemType,
  SoilType,
  StoryCount,
  WindExposure,
} from '../lib/types';

import type { ScheduleItem } from '../lib/header/types';

interface ProjectSetupViewProps {
  state: LateralProjectState;
  windPressurePsf: number;
  sgFactor: number;
  onChange: (updater: (prev: LateralProjectState) => LateralProjectState) => void;
  onHeadersDetected?: (headers: ScheduleItem[]) => void;
  onNext: () => void;
}

export function ProjectSetupView({
  state,
  windPressurePsf,
  sgFactor,
  onChange,
  onHeadersDetected,
  onNext,
}: ProjectSetupViewProps) {
  const { project, wind, seismic, shearConfig } = state;
  const [showDxfModal, setShowDxfModal] = useState(false);
  const [dxfSummary, setDxfSummary] = useState<string | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel" aria-labelledby="setup-heading">
        <div className="panel-header">
          <div>
            <h2 id="setup-heading" className="panel-title">
              Step 1 — One-Time Project Setup
            </h2>
            <p className="field-hint">
              Configure project info, upload optional DXF floor plans (auto-populates grids, shear
              walls &amp; seismic dead loads), and set wind/seismic parameters once.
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
            <span className="data-version-tag">
              Wind ASD: {windPressurePsf.toFixed(1)} psf
            </span>
            <span className="data-version-tag">SG Factor: {sgFactor.toFixed(2)}</span>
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
            <div className="grid-4" style={{ marginTop: 12 }}>
              <div className="field-group">
                <label htmlFor="proj-firm" className="field-label">
                  Firm Name (PDF Header)
                </label>
                <input
                  id="proj-firm"
                  className="text-input"
                  value={project.firmName ?? ''}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, firmName: e.target.value },
                    }))
                  }
                  placeholder="Optional firm name"
                />
              </div>
              <div className="field-group">
                <label htmlFor="proj-initials" className="field-label">
                  Engineer Initials
                </label>
                <input
                  id="proj-initials"
                  className="text-input mono"
                  value={project.engineerInitials ?? ''}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, engineerInitials: e.target.value },
                    }))
                  }
                  placeholder="e.g., A.T."
                />
              </div>
              <div className="field-group">
                <label htmlFor="proj-lic" className="field-label">
                  License / Stamp #
                </label>
                <input
                  id="proj-lic"
                  className="text-input mono"
                  value={project.licenseNumber ?? ''}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, licenseNumber: e.target.value },
                    }))
                  }
                  placeholder="e.g., PE #12345"
                />
              </div>
              <div className="field-group">
                <label htmlFor="proj-rev" className="field-label">
                  Revision Date
                </label>
                <input
                  id="proj-rev"
                  className="text-input mono"
                  value={project.revisionDate ?? ''}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      project: { ...p.project, revisionDate: e.target.value },
                    }))
                  }
                  placeholder="e.g., Rev 1 · 2027-01-01"
                />
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* 2. Building Code */}
          <div>
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <BookOpen size={16} /> 2. Building Code
            </h3>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
              <div className="field-group" style={{ minWidth: 260, maxWidth: 320 }}>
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
              <div style={{ display: 'flex', gap: 8, paddingBottom: 4 }}>
                <span className="data-version-tag">{ASCE_LABELS[project.asceEdition].label}</span>
                <span className="data-version-tag">{SDPWS_LABELS[project.sdpwsEdition].label}</span>
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* 3. Wind Design Parameters */}
          <div>
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Wind size={16} /> 3. Wind Inputs
            </h3>
            <div className="grid-4">
              <div className="field-group">
                <label htmlFor="wind-v" className="field-label">
                  Wind Speed, V (mph)
                </label>
                <input
                  id="wind-v"
                  type="number"
                  className="text-input mono"
                  value={wind.windSpeedMph}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, windSpeedMph: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="wind-h" className="field-label">
                  Mean Roof Height, H (ft)
                </label>
                <input
                  id="wind-h"
                  type="number"
                  className="text-input mono"
                  value={wind.heightFt}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, heightFt: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="wind-elev" className="field-label">
                  Ground Elevation (ft)
                </label>
                <input
                  id="wind-elev"
                  type="number"
                  className="text-input mono"
                  value={wind.groundElevationFt}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, groundElevationFt: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="wind-kzt" className="field-label">
                  <span className="hint-term" title="Accounts for wind speed-up over hills or escarpments (1.0 on flat terrain)">
                    Topographic Factor, Kzt
                  </span>
                </label>
                <input
                  id="wind-kzt"
                  type="number"
                  step="0.05"
                  className="text-input mono"
                  value={wind.kzt}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, kzt: Number(e.target.value) || 1 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="wind-exp" className="field-label">
                  Exposure Category
                </label>
                <select
                  id="wind-exp"
                  className="select-input"
                  value={wind.exposure}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, exposure: e.target.value as WindExposure },
                    }))
                  }
                >
                  {EXPOSURE_OPTIONS.map((exp) => (
                    <option key={exp} value={exp}>
                      Exposure {exp} — {EXPOSURE_INFO[exp].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="wind-enc" className="field-label">
                  Enclosure Classification
                </label>
                <select
                  id="wind-enc"
                  className="select-input"
                  value={wind.enclosure}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, enclosure: e.target.value as EnclosureClass },
                    }))
                  }
                >
                  {ENCLOSURE_OPTIONS.map((enc) => (
                    <option key={enc} value={enc}>
                      {enc}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="wind-zone" className="field-label">
                  Horizontal Pressure Zone
                </label>
                <select
                  id="wind-zone"
                  className="select-input"
                  value={wind.zone}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, zone: e.target.value as HorizontalZone },
                    }))
                  }
                >
                  {ZONE_OPTIONS.map((z) => (
                    <option key={z} value={z}>
                      Zone {z} — {ZONE_INFO[z].label} (min {ZONE_INFO[z].minPsf} psf)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="wind-risk" className="field-label">
                  Risk Category
                </label>
                <select
                  id="wind-risk"
                  className="select-input"
                  value={wind.riskCategory}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      wind: { ...p.wind, riskCategory: e.target.value as RiskCategory },
                    }))
                  }
                >
                  {RISK_CATEGORIES.map((r) => (
                    <option key={r} value={r}>
                      {r} — {RISK_INFO[r]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* 3. Seismic Design Parameters */}
          <div>
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Compass size={16} /> 3. Seismic Design Inputs
            </h3>
            <div className="grid-4">
              <div className="field-group">
                <label htmlFor="seis-sdc" className="field-label">
                  Seismic Design Category
                </label>
                <select
                  id="seis-sdc"
                  className="select-input"
                  value={seismic.sdc}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: { ...p.seismic, sdc: e.target.value as SeismicDesignCategory },
                    }))
                  }
                >
                  {SDC_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      SDC {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="seis-stories" className="field-label">
                  Number of Stories
                </label>
                <select
                  id="seis-stories"
                  className="select-input"
                  value={seismic.stories}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: { ...p.seismic, stories: e.target.value as StoryCount },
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
              <div className="field-group">
                <label htmlFor="seis-sds" className="field-label">
                  <span className="hint-term" title="Design short-period spectral acceleration from the ASCE 7 Hazard Tool (in g)">
                    Sds (g)
                  </span>
                </label>
                <input
                  id="seis-sds"
                  type="number"
                  step="0.01"
                  className="text-input mono"
                  value={seismic.sds}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: { ...p.seismic, sds: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="seis-snow" className="field-label">
                  Base Snow Load (psf)
                </label>
                <input
                  id="seis-snow"
                  type="number"
                  className="text-input mono"
                  value={seismic.baseSnowPsf}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: { ...p.seismic, baseSnowPsf: Number(e.target.value) || 0 },
                    }))
                  }
                />
              </div>
              <div className="field-group" style={{ gridColumn: 'span 2' }}>
                <label htmlFor="seis-system" className="field-label">
                  Shear Wall System Type
                </label>
                <select
                  id="seis-system"
                  className="select-input"
                  value={seismic.shearWallType}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: {
                        ...p.seismic,
                        shearWallType: e.target.value as ShearWallSystemType,
                      },
                    }))
                  }
                >
                  {SHEAR_WALL_SYSTEM_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt} (R = {SHEAR_WALL_SYSTEM_R[opt]})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="seis-soil" className="field-label">
                  Soil Site Class
                </label>
                <select
                  id="seis-soil"
                  className="select-input"
                  value={seismic.soilType}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      seismic: { ...p.seismic, soilType: e.target.value as SoilType },
                    }))
                  }
                >
                  {SOIL_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="seis-rho" className="field-label">
                  <span className="hint-term" title="Redundancy factor ρ (1.0 or 1.3 per ASCE 7 §12.3.4) and seismic ASD load factor (0.7)">
                    Redundancy ρ / ASD Factor
                  </span>
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="seis-rho"
                    type="number"
                    step="0.1"
                    className="text-input mono"
                    value={seismic.redundancyRho}
                    title="Redundancy factor ρ"
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, redundancyRho: Number(e.target.value) || 1 },
                      }))
                    }
                  />
                  <input
                    id="seis-asd"
                    type="number"
                    step="0.05"
                    className="text-input mono"
                    value={seismic.asdFactor}
                    title="ASD load combo factor"
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        seismic: { ...p.seismic, asdFactor: Number(e.target.value) || 0.7 },
                      }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="divider" />

          {/* 4. Framing Species & SDPWS Factors */}
          <div>
            <h3 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Layers size={16} /> 4. Framing Species &amp; SDPWS Factors
            </h3>
            <div className="grid-4">
              <div className="field-group" style={{ gridColumn: 'span 2' }}>
                <label htmlFor="sg-preset" className="field-label">
                  Quick Species Preset (Specific Gravity, G)
                </label>
                <select
                  id="sg-preset"
                  className="select-input"
                  value={
                    SPECIFIC_GRAVITY_PRESETS.some((x) => x.value === shearConfig.specificGravity)
                      ? String(shearConfig.specificGravity)
                      : 'custom'
                  }
                  onChange={(e) => {
                    if (e.target.value === 'custom') return;
                    onChange((p) => ({
                      ...p,
                      shearConfig: { ...p.shearConfig, specificGravity: Number(e.target.value) },
                    }));
                  }}
                >
                  {SPECIFIC_GRAVITY_PRESETS.map((preset) => (
                    <option key={preset.label} value={String(preset.value)}>
                      {preset.label} — G = {preset.value.toFixed(2)}
                    </option>
                  ))}
                  <option value="custom">Custom G</option>
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="sg-val" className="field-label">
                  Specific Gravity, G
                </label>
                <input
                  id="sg-val"
                  type="number"
                  step="0.01"
                  className="text-input mono"
                  value={shearConfig.specificGravity}
                  onChange={(e) =>
                    onChange((p) => ({
                      ...p,
                      shearConfig: {
                        ...p.shearConfig,
                        specificGravity: Number(e.target.value) || 0.43,
                      },
                    }))
                  }
                />
              </div>
              <div className="field-group">
                <label htmlFor="asd-red" className="field-label">
                  ASD Red. Factors (Wind / Seismic)
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="asd-red"
                    type="number"
                    step="0.1"
                    className="text-input mono"
                    value={shearConfig.windAsdFactor}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        shearConfig: {
                          ...p.shearConfig,
                          windAsdFactor: Number(e.target.value) || 2.0,
                        },
                      }))
                    }
                  />
                  <input
                    type="number"
                    step="0.1"
                    className="text-input mono"
                    value={shearConfig.seismicAsdFactor}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        shearConfig: {
                          ...p.shearConfig,
                          seismicAsdFactor: Number(e.target.value) || 2.8,
                        },
                      }))
                    }
                  />
                </div>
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
            if (res.detectedHeaders.length > 0 && onHeadersDetected) {
              onHeadersDetected(res.detectedHeaders);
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
