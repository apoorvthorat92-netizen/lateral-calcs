export type WindExposure = 'B' | 'C' | 'D';

export type RowStatus = 'OK' | 'ENGINEERING_REQUIRED';

export interface HeaderRowOk {
  source_row: number;
  span_ft: number;
  roof_trib_ft: number;
  floor_trib_ft: number;
  roof_snow: number;
  king_studs_exp_b: number;
  king_studs_exp_c: number;
  trimmers: number;
  header_size: string;
  members: number;
  description: string;
  status: 'OK';
}

export interface HeaderRowEngineeringRequired {
  source_row: number;
  span_ft: number;
  roof_trib_ft: number;
  floor_trib_ft: number;
  roof_snow: number;
  king_studs_exp_b: number;
  king_studs_exp_c: number;
  trimmers: null;
  header_size: null;
  members: null;
  description: null;
  status: 'ENGINEERING_REQUIRED';
}

export type HeaderRow = HeaderRowOk | HeaderRowEngineeringRequired;

export interface HeaderTableMeta {
  sourceFile: string;
  version: string;
  sha256: string;
  rowCount: number;
  okCount: number;
  engineeringRequiredCount: number;
  lookupKey: string[];
}

export interface HeaderTableDataset {
  meta: HeaderTableMeta;
  rows: HeaderRow[];
}

export interface LookupInput {
  exposure: WindExposure;
  span_ft: number;
  roof_trib_ft: number;
  floor_trib_ft: number;
  roof_snow: number;
  wall_height_ft?: number;
  wall_dead_psf?: number;
  opening_height_in?: number;
}

export interface LookupResultOk {
  kind: 'OK';
  row: HeaderRowOk;
  exposure: WindExposure;
  kingStuds: number;
  description: string;
  headerSize: string;
  members: number;
  trimmers: number;
  sourceRow: number;
}

export interface LookupResultEngineeringRequired {
  kind: 'ENGINEERING_REQUIRED';
  row: HeaderRowEngineeringRequired;
  exposure: WindExposure;
  kingStuds: number;
  message: 'Engineering required: no prescriptive header for this case';
  sourceRow: number;
}

export interface LookupResultNotFound {
  kind: 'NOT_FOUND';
  input: LookupInput;
  message: 'Combination not in schedule';
}

export type LookupResult =
  | LookupResultOk
  | LookupResultEngineeringRequired
  | LookupResultNotFound;

export type SnowType = 'heated' | 'unheated';

export interface ScheduleItem {
  id: string;
  level?: string;
  mark: string;
  qty: number;
  exposure: WindExposure;
  span_ft: number;
  roof_trib_ft: number;
  floor_trib_ft: number;
  roof_snow: number;
  wall_height_ft?: number;
  wall_dead_psf?: number;
  opening_height_in?: number;
  snowType?: SnowType;
  note?: string;
}

export interface ProjectInfo {
  projectNumber: string;
  name: string;
  address: string;
  designer: string;
  heatedSnow: number;
  unheatedSnow: number;
  defaultExposure: WindExposure;
  defaultRoofTrib: number;
  defaultFloorTrib: number;
  defaultWallHeightFt: number;
}

export interface ProjectState {
  project: ProjectInfo;
  items: ScheduleItem[];
}
