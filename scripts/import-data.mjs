import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const DEFAULT_INPUT = path.join(projectRoot, 'data', 'header_table.csv');
const DEFAULT_OUTPUT = path.join(projectRoot, 'src', 'data', 'headerTable.json');

const EXPECTED_ROW_COUNT = 2283;
const EXPECTED_ENG_REQUIRED_COUNT = 384;
const REQUIRED_COLUMNS = [
  'source_row',
  'span_ft',
  'roof_trib_ft',
  'floor_trib_ft',
  'roof_snow',
  'king_studs_exp_b',
  'king_studs_exp_c',
  'trimmers',
  'header_size',
  'members',
  'description',
  'status',
];

/**
 * RFC-4180 CSV parser supporting quoted fields and escaped double quotes ("").
 * Handles CRLF (\r\n) and LF (\n) line endings and optional UTF-8 BOM.
 */
export function parseCsv(rawText) {
  const text = rawText.replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        records.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error('CSV parse error: unterminated quoted field.');
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') {
      records.push(row);
    }
  }

  if (records.length === 0) {
    throw new Error('CSV parse error: file is empty.');
  }

  const headers = records[0].map((h) => h.trim());
  const missingCols = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  if (missingCols.length > 0) {
    throw new Error(`CSV validation error: missing required columns: ${missingCols.join(', ')}`);
  }

  const rows = [];
  for (let i = 1; i < records.length; i += 1) {
    const values = records[i];
    if (values.length !== headers.length) {
      throw new Error(
        `CSV parse error on data row ${i + 1}: expected ${headers.length} columns, got ${values.length}.`
      );
    }
    const obj = {};
    for (let j = 0; j < headers.length; j += 1) {
      obj[headers[j]] = values[j];
    }
    rows.push(obj);
  }

  return rows;
}

function parseStrictInt(value, fieldName, sourceRow) {
  const trimmed = String(value ?? '').trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(
      `Validation error at Excel source_row ${sourceRow}: "${fieldName}" must be an integer, got "${value}".`
    );
  }
  return Number.parseInt(trimmed, 10);
}

/**
 * Validates all rows from header_table.csv and returns structured JSON payload.
 */
export function buildHeaderTableData(rawCsvText, sourceFileName = 'header_table.csv') {
  const rawRows = parseCsv(rawCsvText);

  if (rawRows.length !== EXPECTED_ROW_COUNT) {
    throw new Error(
      `Validation error: expected exactly ${EXPECTED_ROW_COUNT} rows, got ${rawRows.length}.`
    );
  }

  const seenKeys = new Map();
  let engRequiredCount = 0;
  let okCount = 0;
  const rows = [];

  for (const raw of rawRows) {
    const sourceRow = parseStrictInt(raw.source_row, 'source_row', raw.source_row);
    const spanFt = parseStrictInt(raw.span_ft, 'span_ft', sourceRow);
    const roofTribFt = parseStrictInt(raw.roof_trib_ft, 'roof_trib_ft', sourceRow);
    const floorTribFt = parseStrictInt(raw.floor_trib_ft, 'floor_trib_ft', sourceRow);
    const roofSnow = parseStrictInt(raw.roof_snow, 'roof_snow', sourceRow);
    const kingStudsExpB = parseStrictInt(raw.king_studs_exp_b, 'king_studs_exp_b', sourceRow);
    const kingStudsExpC = parseStrictInt(raw.king_studs_exp_c, 'king_studs_exp_c', sourceRow);
    const status = String(raw.status ?? '').trim();

    if (status !== 'OK' && status !== 'ENGINEERING_REQUIRED') {
      throw new Error(
        `Validation error at Excel source_row ${sourceRow}: invalid status "${raw.status}".`
      );
    }

    const key = `${spanFt}|${roofTribFt}|${floorTribFt}|${roofSnow}`;
    if (seenKeys.has(key)) {
      throw new Error(
        `Validation error: duplicate key (${spanFt}, ${roofTribFt}, ${floorTribFt}, ${roofSnow}) at Excel source_row ${sourceRow} (first seen at source_row ${seenKeys.get(key)}).`
      );
    }
    seenKeys.set(key, sourceRow);

    if (status === 'OK') {
      okCount += 1;
      const headerSize = raw.header_size;
      const description = raw.description;
      const trimmersRaw = String(raw.trimmers ?? '').trim();
      const membersRaw = String(raw.members ?? '').trim();

      if (!String(headerSize ?? '').trim()) {
        throw new Error(
          `Validation error at Excel source_row ${sourceRow}: OK row is missing header_size.`
        );
      }
      if (!membersRaw) {
        throw new Error(
          `Validation error at Excel source_row ${sourceRow}: OK row is missing members.`
        );
      }
      if (!trimmersRaw) {
        throw new Error(
          `Validation error at Excel source_row ${sourceRow}: OK row is missing trimmers.`
        );
      }
      if (!String(description ?? '').trim()) {
        throw new Error(
          `Validation error at Excel source_row ${sourceRow}: OK row is missing description.`
        );
      }

      const trimmers = parseStrictInt(trimmersRaw, 'trimmers', sourceRow);
      const members = parseStrictInt(membersRaw, 'members', sourceRow);

      rows.push({
        source_row: sourceRow,
        span_ft: spanFt,
        roof_trib_ft: roofTribFt,
        floor_trib_ft: floorTribFt,
        roof_snow: roofSnow,
        king_studs_exp_b: kingStudsExpB,
        king_studs_exp_c: kingStudsExpC,
        trimmers,
        header_size: headerSize,
        members,
        description,
        status: 'OK',
      });
    } else {
      engRequiredCount += 1;
      rows.push({
        source_row: sourceRow,
        span_ft: spanFt,
        roof_trib_ft: roofTribFt,
        floor_trib_ft: floorTribFt,
        roof_snow: roofSnow,
        king_studs_exp_b: kingStudsExpB,
        king_studs_exp_c: kingStudsExpC,
        trimmers: null,
        header_size: null,
        members: null,
        description: null,
        status: 'ENGINEERING_REQUIRED',
      });
    }
  }

  if (engRequiredCount !== EXPECTED_ENG_REQUIRED_COUNT) {
    throw new Error(
      `Validation error: expected exactly ${EXPECTED_ENG_REQUIRED_COUNT} ENGINEERING_REQUIRED rows, got ${engRequiredCount}.`
    );
  }

  const sha256 = crypto
    .createHash('sha256')
    .update(rawCsvText.replace(/\r\n/g, '\n'))
    .digest('hex')
    .slice(0, 12);

  return {
    meta: {
      sourceFile: sourceFileName,
      version: `HT-${sha256.toUpperCase()}`,
      sha256,
      rowCount: rows.length,
      okCount,
      engineeringRequiredCount: engRequiredCount,
      lookupKey: ['span_ft', 'roof_trib_ft', 'floor_trib_ft', 'roof_snow'],
    },
    rows,
  };
}

function main() {
  const inputPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_INPUT;
  const outputPath = process.argv[3] ? path.resolve(process.argv[3]) : DEFAULT_OUTPUT;

  const rawCsv = fs.readFileSync(inputPath, 'utf-8');
  const dataset = buildHeaderTableData(rawCsv, path.basename(inputPath));

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(dataset), 'utf-8');

  console.log(
    `[import-data] Validated ${dataset.meta.rowCount} rows ` +
      `(${dataset.meta.okCount} OK, ${dataset.meta.engineeringRequiredCount} ENGINEERING_REQUIRED) ` +
      `-> ${path.relative(projectRoot, outputPath)} [version ${dataset.meta.version}]`
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  try {
    main();
  } catch (err) {
    console.error(`[import-data] FAILED: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
