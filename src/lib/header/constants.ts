import type { LookupInput, WindExposure } from './types';

export const EXPOSURE_OPTIONS: readonly WindExposure[] = ['B', 'C', 'D'] as const;
export const SPAN_OPTIONS: readonly number[] = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20,
] as const;
export const ROOF_TRIB_OPTIONS: readonly number[] = [0, 5, 10, 15, 20, 25, 30, 35] as const;
export const FLOOR_TRIB_OPTIONS: readonly number[] = [0, 10, 15, 20, 25, 30, 35] as const;
export const WALL_HEIGHT_OPTIONS: readonly number[] = [0, 8, 9, 10, 11, 12, 14, 16, 18, 20] as const;
export const WALL_DEAD_PSF = 12; // Exterior 2x6 wood stud wall dead load (ASCE 7 Table C3.1-1a: ~11-12 psf)

export interface WallAssemblyOption {
  id: string;
  label: string;
  deadPsf: number;
  note: string;
}

export const WALL_ASSEMBLY_OPTIONS: readonly WallAssemblyOption[] = [
  {
    id: 'std-2x6',
    label: '2×6 Stud Wall — Siding (12 psf)',
    deadPsf: 12,
    note: 'ASCE 7 Table C3.1-1a exterior wood-frame wall',
  },
  {
    id: 'brick-4',
    label: '4" Brick Veneer on 2×6 (48 psf)',
    deadPsf: 48,
    note: 'ASCE 7-22 Table C3.1-1a: 2×6 @ 16" w/ 5/8" GWB, insulated, anchored brick veneer',
  },
  {
    id: 'brick-6',
    label: '6" Brick Veneer on 2×6 (70 psf)',
    deadPsf: 70,
    note: '12 psf stud wall + ~58 psf 6" clay brick wythe (~120 pcf w/ mortar)',
  },
  {
    id: 'stone-4',
    label: '4" Stone Veneer on 2×6 (65 psf)',
    deadPsf: 65,
    note: '12 psf stud wall + ~53 psf 4" natural stone wythe (~155–160 pcf w/ mortar)',
  },
  {
    id: 'stone-6',
    label: '6" Stone Veneer on 2×6 (90 psf)',
    deadPsf: 90,
    note: '12 psf stud wall + ~78 psf 6" natural stone wythe (~155–160 pcf w/ mortar)',
  },
] as const;
export const OPENING_HEIGHT_OPTIONS: readonly { valueIn: number; label: string }[] = [
  { valueIn: 36, label: "3'-0\"" },
  { valueIn: 48, label: "4'-0\"" },
  { valueIn: 60, label: "5'-0\"" },
  { valueIn: 72, label: "6'-0\"" },
  { valueIn: 80, label: "6'-8\" — std door" },
  { valueIn: 84, label: "7'-0\"" },
  { valueIn: 96, label: "8'-0\"" },
  { valueIn: 108, label: "9'-0\"" },
  { valueIn: 120, label: "10'-0\"" },
  { valueIn: 144, label: "12'-0\"" },
  { valueIn: 168, label: "14'-0\"" },
] as const;
export const DEFAULT_OPENING_HEIGHT_IN = 80;
export const BOTTOM_PLATE_THICKNESS_IN = 1.5;
export const ROOF_SNOW_OPTIONS: readonly number[] = [0, 10, 20, 30, 40, 50, 60, 70] as const;
export const EXTENDED_SNOW_OPTIONS: readonly number[] = [
  80, 90, 100, 110, 120, 130, 140, 150,
] as const;
export const ALL_SNOW_OPTIONS: readonly number[] = [
  ...ROOF_SNOW_OPTIONS,
  ...EXTENDED_SNOW_OPTIONS,
] as const;
export const MAX_PRESCRIPTIVE_SNOW = 70;

export const DEFAULT_INPUT: LookupInput = {
  exposure: 'C',
  span_ft: 3,
  roof_trib_ft: 0,
  floor_trib_ft: 0,
  roof_snow: 30,
};

export const DESIGN_CRITERIA: readonly string[] = [
  '2x6 walls only',
  'Live floor load 40 psf',
  'Dead load 15 psf, roof and floor',
  'King stud prescription per IRC 2018 Table R602.7.5',
  'Multi-member headers are composed of identical members (show member count from the data)',
] as const;

export const ENGINEERING_REQUIRED_MESSAGE =
  'Engineering required: no prescriptive header for this case';

export const NOT_FOUND_MESSAGE = 'Combination not in schedule';
