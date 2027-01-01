import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildHeaderTableData, parseCsv } from '../../../scripts/import-data.mjs';
import { ENGINEERING_REQUIRED_MESSAGE, NOT_FOUND_MESSAGE } from './constants';
import { HEADER_DATASET, lookupHeader } from './lookup';
import type { WindExposure } from './types';

const CSV_PATH = path.resolve(process.cwd(), 'data', 'header_table.csv');
const RAW_CSV = fs.readFileSync(CSV_PATH, 'utf-8');

describe('Dataset metadata & validation invariants', () => {
  it('loads 2,283 rows with 1,899 OK and 384 ENGINEERING_REQUIRED', () => {
    expect(HEADER_DATASET.meta.rowCount).toBe(2283);
    expect(HEADER_DATASET.rows.length).toBe(2283);
    expect(HEADER_DATASET.meta.okCount).toBe(1899);
    expect(HEADER_DATASET.meta.engineeringRequiredCount).toBe(384);
  });

  it('contains roof_snow = 10 rows even though the Excel dropdown omits it', () => {
    const snow10Rows = HEADER_DATASET.rows.filter((r) => r.roof_snow === 10);
    expect(snow10Rows.length).toBeGreaterThan(0);
    const sample = snow10Rows[0];
    const result = lookupHeader({
      exposure: 'C',
      span_ft: sample.span_ft,
      roof_trib_ft: sample.roof_trib_ft,
      floor_trib_ft: sample.floor_trib_ft,
      roof_snow: 10,
    });
    expect(result.kind).toBe(sample.status);
  });
});

describe('Acceptance tests (exact specification)', () => {
  const okCases: Array<{
    exp: WindExposure;
    span: number;
    roof: number;
    floor: number;
    snow: number;
    header: string;
    trimmers: number;
    kings: number;
  }> = [
    {
      exp: 'C',
      span: 18,
      roof: 10,
      floor: 20,
      snow: 30,
      header: '5 1/4" x 18" 2.0E PSL',
      trimmers: 3,
      kings: 4,
    },
    {
      exp: 'B',
      span: 18,
      roof: 10,
      floor: 20,
      snow: 30,
      header: '5 1/4" x 18" 2.0E PSL',
      trimmers: 3,
      kings: 2,
    },
    { exp: 'C', span: 2, roof: 0, floor: 10, snow: 0, header: '(2) 2x8', trimmers: 1, kings: 1 },
    { exp: 'B', span: 9, roof: 0, floor: 10, snow: 0, header: '(2) 2x12', trimmers: 2, kings: 2 },
    { exp: 'C', span: 9, roof: 0, floor: 10, snow: 0, header: '(2) 2x12', trimmers: 2, kings: 3 },
    {
      exp: 'C',
      span: 12,
      roof: 0,
      floor: 20,
      snow: 0,
      header: '5 1/4" x 11 7/8" 2.0E PSL',
      trimmers: 2,
      kings: 3,
    },
    {
      exp: 'C',
      span: 3,
      roof: 25,
      floor: 25,
      snow: 70,
      header: '(2) 1 3/4" x 5 1/2" 2.0E LVL',
      trimmers: 2,
      kings: 1,
    },
  ];

  for (const tc of okCases) {
    it(`Exp ${tc.exp} | ${tc.span}ft | R${tc.roof} | F${tc.floor} | S${tc.snow} -> ${tc.header}`, () => {
      const res = lookupHeader({
        exposure: tc.exp,
        span_ft: tc.span,
        roof_trib_ft: tc.roof,
        floor_trib_ft: tc.floor,
        roof_snow: tc.snow,
      });

      expect(res.kind).toBe('OK');
      if (res.kind === 'OK') {
        expect(res.description).toBe(tc.header);
        expect(res.trimmers).toBe(tc.trimmers);
        expect(res.kingStuds).toBe(tc.kings);
      }
    });
  }

  it('Exp C | 20ft | R25 | F25 | S70 -> Engineering required, 4 kings (reference)', () => {
    const res = lookupHeader({
      exposure: 'C',
      span_ft: 20,
      roof_trib_ft: 25,
      floor_trib_ft: 25,
      roof_snow: 70,
    });

    expect(res.kind).toBe('ENGINEERING_REQUIRED');
    if (res.kind === 'ENGINEERING_REQUIRED') {
      expect(res.message).toBe(ENGINEERING_REQUIRED_MESSAGE);
      expect(res.kingStuds).toBe(4);
      expect(res.row.header_size).toBeNull();
      expect(res.row.members).toBeNull();
      expect(res.row.trimmers).toBeNull();
    }
  });

  it('Exp C | 14ft | R0 | F10 | S0 -> Not in schedule', () => {
    const res = lookupHeader({
      exposure: 'C',
      span_ft: 14,
      roof_trib_ft: 0,
      floor_trib_ft: 10,
      roof_snow: 0,
    });

    expect(res.kind).toBe('NOT_FOUND');
    if (res.kind === 'NOT_FOUND') {
      expect(res.message).toBe(NOT_FOUND_MESSAGE);
    }
  });

  it('Exp C | 8ft | R0 | F20 | S30 -> Not in schedule', () => {
    const res = lookupHeader({
      exposure: 'C',
      span_ft: 8,
      roof_trib_ft: 0,
      floor_trib_ft: 20,
      roof_snow: 30,
    });

    expect(res.kind).toBe('NOT_FOUND');
    if (res.kind === 'NOT_FOUND') {
      expect(res.message).toBe(NOT_FOUND_MESSAGE);
    }
  });
});

describe('Exhaustive CSV parity test (all 2,283 rows x Exposure B & C)', () => {
  it('matches every CSV row verbatim for both Exposure B and C (4,566 lookups)', () => {
    const csvRows = parseCsv(RAW_CSV);
    expect(csvRows.length).toBe(2283);

    let checks = 0;
    for (const csvRow of csvRows) {
      const span_ft = Number.parseInt(csvRow.span_ft, 10);
      const roof_trib_ft = Number.parseInt(csvRow.roof_trib_ft, 10);
      const floor_trib_ft = Number.parseInt(csvRow.floor_trib_ft, 10);
      const roof_snow = Number.parseInt(csvRow.roof_snow, 10);
      const expectedSourceRow = Number.parseInt(csvRow.source_row, 10);
      const expectedKingsB = Number.parseInt(csvRow.king_studs_exp_b, 10);
      const expectedKingsC = Number.parseInt(csvRow.king_studs_exp_c, 10);

      for (const exposure of ['B', 'C'] as const) {
        const res = lookupHeader({
          exposure,
          span_ft,
          roof_trib_ft,
          floor_trib_ft,
          roof_snow,
        });

        const expectedKings = exposure === 'B' ? expectedKingsB : expectedKingsC;
        expect(res.kind).toBe(csvRow.status);

        if (csvRow.status === 'OK') {
          expect(res.kind).toBe('OK');
          if (res.kind === 'OK') {
            expect(res.sourceRow).toBe(expectedSourceRow);
            expect(res.kingStuds).toBe(expectedKings);
            expect(res.trimmers).toBe(Number.parseInt(csvRow.trimmers, 10));
            expect(res.members).toBe(Number.parseInt(csvRow.members, 10));
            expect(res.headerSize).toBe(csvRow.header_size);
            expect(res.description).toBe(csvRow.description);
          }
        } else {
          expect(res.kind).toBe('ENGINEERING_REQUIRED');
          if (res.kind === 'ENGINEERING_REQUIRED') {
            expect(res.sourceRow).toBe(expectedSourceRow);
            expect(res.kingStuds).toBe(expectedKings);
            expect(res.row.trimmers).toBeNull();
            expect(res.row.members).toBeNull();
            expect(res.row.header_size).toBeNull();
            expect(res.row.description).toBeNull();
          }
        }
        checks += 1;
      }
    }

    expect(checks).toBe(4566);
  });
});

describe('Build-time CSV validation script failures', () => {
  const lines = RAW_CSV.replace(/\r\n/g, '\n').trimEnd().split('\n');
  const header = lines[0];
  const dataLines = lines.slice(1);

  it('fails if row count is not 2283', () => {
    const shortCsv = [header, ...dataLines.slice(0, 2282)].join('\n');
    expect(() => buildHeaderTableData(shortCsv)).toThrow(/expected exactly 2283 rows/i);
  });

  it('fails if any key is duplicated', () => {
    const modified = [...dataLines];
    // Duplicate row 0 key onto row 1
    modified[1] = modified[0].replace(/^11,/, '9999,');
    expect(() => buildHeaderTableData([header, ...modified].join('\n'))).toThrow(/duplicate key/i);
  });

  it('fails if ENGINEERING_REQUIRED count is not 384', () => {
    const modified = [...dataLines];
    const engIdx = modified.findIndex((l) => l.endsWith(',ENGINEERING_REQUIRED'));
    modified[engIdx] = modified[engIdx].replace(
      ',,,,,ENGINEERING_REQUIRED',
      ',1,2x8,2,(2) 2x8,OK'
    );
    expect(() => buildHeaderTableData([header, ...modified].join('\n'))).toThrow(
      /expected exactly 384 ENGINEERING_REQUIRED/i
    );
  });

  it('fails if an OK row lacks header_size, members, or trimmers', () => {
    const modified = [...dataLines];
    modified[0] = '11,2,0,10,0,1,1,1,,2,(2) 2x8,OK';
    expect(() => buildHeaderTableData([header, ...modified].join('\n'))).toThrow(
      /missing header_size/i
    );

    modified[0] = '11,2,0,10,0,1,1,1,2x8,,(2) 2x8,OK';
    expect(() => buildHeaderTableData([header, ...modified].join('\n'))).toThrow(
      /missing members/i
    );

    modified[0] = '11,2,0,10,0,1,1,,2x8,2,(2) 2x8,OK';
    expect(() => buildHeaderTableData([header, ...modified].join('\n'))).toThrow(
      /missing trimmers/i
    );
  });
});
