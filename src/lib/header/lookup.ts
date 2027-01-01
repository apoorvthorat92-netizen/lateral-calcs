import rawDataset from '../../data/headerTable.json';
import { ENGINEERING_REQUIRED_MESSAGE, NOT_FOUND_MESSAGE } from './constants';
import type { HeaderRow, HeaderTableDataset, LookupInput, LookupResult } from './types';

export const HEADER_DATASET = rawDataset as HeaderTableDataset;

export function makeLookupKey(
  span_ft: number,
  roof_trib_ft: number,
  floor_trib_ft: number,
  roof_snow: number
): string {
  return `${span_ft}|${roof_trib_ft}|${floor_trib_ft}|${roof_snow}`;
}

export function buildLookupIndex(rows: readonly HeaderRow[]): ReadonlyMap<string, HeaderRow> {
  const index = new Map<string, HeaderRow>();
  for (const row of rows) {
    const key = makeLookupKey(row.span_ft, row.roof_trib_ft, row.floor_trib_ft, row.roof_snow);
    index.set(key, row);
  }
  return index;
}

export const DEFAULT_LOOKUP_INDEX: ReadonlyMap<string, HeaderRow> = buildLookupIndex(
  HEADER_DATASET.rows
);

/**
 * Pure exact-match lookup against header_table.csv data.
 * No structural formulas, no rounding, no interpolation, no nearest-row fallback.
 */
export function lookupHeader(
  input: LookupInput,
  index: ReadonlyMap<string, HeaderRow> = DEFAULT_LOOKUP_INDEX
): LookupResult {
  const key = makeLookupKey(
    input.span_ft,
    input.roof_trib_ft,
    input.floor_trib_ft,
    input.roof_snow
  );
  const row = index.get(key);

  if (!row) {
    return {
      kind: 'NOT_FOUND',
      input: { ...input },
      message: NOT_FOUND_MESSAGE,
    };
  }

  const kingStuds = input.exposure === 'B' ? row.king_studs_exp_b : row.king_studs_exp_c;

  if (row.status === 'ENGINEERING_REQUIRED') {
    return {
      kind: 'ENGINEERING_REQUIRED',
      row,
      exposure: input.exposure,
      kingStuds,
      message: ENGINEERING_REQUIRED_MESSAGE,
      sourceRow: row.source_row,
    };
  }

  return {
    kind: 'OK',
    row,
    exposure: input.exposure,
    kingStuds,
    description: row.description,
    headerSize: row.header_size,
    members: row.members,
    trimmers: row.trimmers,
    sourceRow: row.source_row,
  };
}
