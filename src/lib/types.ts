export type WindExposure = 'B' | 'C' | 'D';
export type EnclosureClass = 'Enclosed' | 'Partially Enclosed' | 'Open';
export type RiskCategory = 'I' | 'II' | 'III' | 'IV';
export type HorizontalZone = 'A' | 'B' | 'C' | 'D';

export type SeismicDesignCategory = 'D' | 'D1';
export type StoryCount = 'One Story' | 'Two Stories' | 'Three Stories';
export type StoryLevel = 'First Story' | 'Second Story' | 'Third Story';
export type SoilType =
  | 'Hard Rock, A'
  | 'Rock, B'
  | 'Very Stiff Soil, C'
  | 'Stiff Soil, D (typical)'
  | 'Soft Soil, E';

export type ShearWallSystemType =
  | 'Light-frame walls sheathed with wood structural panels'
  | 'Reinforced Concrete Shear Walls'
  | 'Light-frame walls with shear panels of all other material'
  | 'CFS Walls with Wood Structural Panels'
  | 'Unreinforced Concrete Shear Wall'
  | 'Cantilever Column System (Pole Building)';

export type ShearWallCode = 'SW0' | 'SW1' | 'SW2' | 'SW3' | 'SW4' | 'SW5' | 'SW6' | 'SW7';
export type WallMethod = 'PERF' | 'SEG';
export type TieType = 'Hold Down' | 'Strap Tie';
export type OverturningSource = 'Wind' | 'Seismic' | 'Governing';
export type StudSpacing = '12" O.C.' | '16" O.C.' | '20" O.C.' | '24" O.C.';
export type FieldNailSpacing = '6" O.C.' | '12" O.C.';

export type BuildingCodeEdition = 'IBC_2024' | 'IBC_2021' | 'IBC_2018' | 'IBC_2015';
export type AsceEdition = 'ASCE_7_22' | 'ASCE_7_16' | 'ASCE_7_10';
export type SdpwsEdition = 'SDPWS_2021' | 'SDPWS_2015';

export interface ProjectInfo {
  projectNumber: string;
  name: string;
  address: string;
  designer: string;
  date: string;
  firmName?: string;
  engineerInitials?: string;
  licenseNumber?: string;
  revisionDate?: string;
  buildingCode: BuildingCodeEdition;
  asceEdition: AsceEdition;
  sdpwsEdition: SdpwsEdition;
  heatedSnowPsf?: number;
  unheatedSnowPsf?: number;
}

export interface WindInputs {
  windSpeedMph: number;
  heightFt: number;
  groundElevationFt: number;
  exposure: WindExposure;
  enclosure: EnclosureClass;
  zone: HorizontalZone;
  kzt: number;
  riskCategory: RiskCategory;
  // Building geometry for hidden Wind sheet (ASCE 7-10 Chpt 27 MWFRS)
  lengthFt: number;
  widthFt: number;
  roofPitchX12: number;
  gustFactorG: number;
  kd: number;
  windMinMode?: 'code_asd' | 'conservative_16';
}

export interface DeadLoadRow {
  id: string;
  source: string;
  lengthFt: number;
  widthFt: number;
  customPsf?: number;
}

export interface SeismicInputs {
  sdc: SeismicDesignCategory;
  stories: StoryCount;
  riskCategory: Exclude<RiskCategory, 'I'>;
  shearWallType: ShearWallSystemType;
  soilType: SoilType;
  baseSnowPsf: number;
  sds: number;
  asdFactor: number;
  redundancyRho: number;
  roofLoads: DeadLoadRow[];
  upperFloorLoads: DeadLoadRow[]; // 2nd story (for 2-story) or 3rd story (for 3-story)
  secondFloorLoads: DeadLoadRow[]; // 2nd story (for 3-story only)
}

export interface ShearCapacityInputs {
  specificGravity: number;
  windAsdFactor: number;
  seismicAsdFactor: number;
  unblockedStudSpacing: StudSpacing;
  unblockedFieldNail: FieldNailSpacing;
}

export interface PerfWallSegment {
  id: string;
  kind: 'pier' | 'opening';
  lengthFt: number;
  openingHeightFt?: number; // used when kind === 'opening'
}

export interface PerfWallRow {
  id: string;
  swCode: ShearWallCode;
  perfLengthFt: number;
  fullHeightLengthFt: number;
  shortestSegFt: number;
  wallHeightFt: number;
  openingHeightFt: number;
  segments?: PerfWallSegment[]; // optional explicit left-to-right piers & openings
  deadLoadPlf?: number; // Permanent dead load bearing on wall (default 0 plf conservative)
  windUpliftPlf?: number; // Concurrent ASD roof wind uplift (0.6W, plf) deducted when wind governs
  tensionAboveLb?: number; // Hold-down tension carried down from stacked wall above (lb)
  offsetFromGridFt?: number; // Out-of-plane offset distance from grid line (ft)
  isInterior?: boolean; // Interior shear wall (e.g. from S-nonbearing layer)
}

export interface SegWallRow {
  id: string;
  swCode: ShearWallCode;
  lengthFt: number;
  heightFt: number;
  deadLoadPlf?: number; // Permanent dead load bearing on wall (default 0 plf conservative)
  windUpliftPlf?: number; // Concurrent ASD roof wind uplift (0.6W, plf) deducted when wind governs
  tensionAboveLb?: number; // Hold-down tension carried down from stacked wall above (lb)
  offsetFromGridFt?: number; // Out-of-plane offset distance from grid line (ft)
  isInterior?: boolean; // Interior shear wall (e.g. from S-nonbearing layer)
}

export interface GridLineItem {
  id: string;
  name: string;
  method: WallMethod;
  story: StoryLevel;
  // Wind tributary area
  windHeight1Ft: number;
  windWidth1Ft: number;
  windHeight2Ft: number;
  windWidth2Ft: number;
  // Seismic proportion
  totalBuildingWidthFt: number;
  seismicTribWidthFt: number | null; // null => link to windWidth1Ft (matches Excel =C12)
  // Walls
  perfWalls: PerfWallRow[];
  segWalls: SegWallRow[];
  // Overturning / Hold-down
  tieType: TieType;
  overturningSource: OverturningSource;
  holdDownOffsetIn?: number; // Edge-to-bolt inset e (in) for L - 2e moment arm (default 0)
  isInterior?: boolean; // Interior shear wall line checklist flag
  note?: string;
}

export interface LrpItem {
  id: string;
  location: string;
  description: string;
  windHeightFt: number;
  windWidthFt: number;
  panelWidthIn: number;
  panelHeightFt: number;
  panelCount: number;
  bothSides: boolean;
  windPressurePsf: number | null; // null => use calculated wind pressure
}

export interface GridAxisDef {
  id: string;
  label: string; // e.g., "A", "B", "C" or "1", "2", "3"
  spacingToNextFt: number; // distance to next grid line (unused/0 for last grid)
}

export interface GridPlanData {
  horizontalGrids: GridAxisDef[]; // A, B, C... (top to bottom)
  verticalGrids: GridAxisDef[]; // 1, 2, 3... (left to right)
}

export interface LateralProjectState {
  project: ProjectInfo;
  wind: WindInputs;
  seismic: SeismicInputs;
  shearConfig: ShearCapacityInputs;
  gridPlan: GridPlanData;
  gridLines: GridLineItem[];
  lrpItems: LrpItem[];
}
