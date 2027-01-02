import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DEFAULT_OPENING_HEIGHT_IN, DESIGN_CRITERIA } from './constants';
import {
  computeTrimmerCutLengthIn,
  formatFeetInches,
  resolveHeader,
} from './engineered';
import { HEADER_DATASET } from './lookup';
import { sortItemsByLevel } from './storage';
import type { ProjectState, ScheduleItem } from './types';

function csvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatExportDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function formatSnowType(item: ScheduleItem): string {
  if (item.snowType === 'heated') return 'Heated';
  if (item.snowType === 'unheated') return 'Unheated';
  return '—';
}

function safeFileSlug(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'project';
}

function projectDisplayLabel(state: ProjectState): string {
  const num = state.project.projectNumber.trim();
  const name = state.project.name.trim();
  if (num && name) return `${num} — ${name}`;
  return num || name || 'Untitled Project';
}

export function buildScheduleCsv(
  state: ProjectState,
  exportDate: string = formatExportDate()
): string {
  const lines: string[] = [];

  lines.push(
    ['Header Schedule Selector — US Single-Family Timber Framed (Colorado)'].map(csvCell).join(',')
  );
  lines.push(['Project Number', state.project.projectNumber || ''].map(csvCell).join(','));
  lines.push(['Project Name', state.project.name || ''].map(csvCell).join(','));
  lines.push(['Project Address', state.project.address || ''].map(csvCell).join(','));
  lines.push(['Designer', state.project.designer || ''].map(csvCell).join(','));
  lines.push(['Heated Roof Snow Load (psf)', state.project.heatedSnow].map(csvCell).join(','));
  lines.push(['Unheated Roof Snow Load (psf)', state.project.unheatedSnow].map(csvCell).join(','));
  lines.push(['Export Date', exportDate].map(csvCell).join(','));
  lines.push(['Data Version', HEADER_DATASET.meta.version].map(csvCell).join(','));
  lines.push('');
  lines.push(['Design Criteria'].map(csvCell).join(','));
  for (const criterion of DESIGN_CRITERIA) {
    lines.push([criterion].map(csvCell).join(','));
  }
  lines.push('');

  const headers = [
    'Level',
    'Mark',
    'Qty',
    'Snow Type',
    'Roof Snow (psf)',
    'Span (ft)',
    'Wind Exposure',
    'Roof Trib (ft)',
    'Floor Trib (ft)',
    'Status',
    'Header (description)',
    'Members',
    'Trimmers',
    'King Studs',
    'Source / Method',
    'Note',
  ];
  lines.push(headers.map(csvCell).join(','));

  const sortedItems = sortItemsByLevel(state.items);
  for (const item of sortedItems) {
    const levelLabel = item.level?.trim() || '';
    const res = resolveHeader({
      exposure: item.exposure,
      span_ft: item.span_ft,
      roof_trib_ft: item.roof_trib_ft,
      floor_trib_ft: item.floor_trib_ft,
      roof_snow: item.roof_snow,
    });

    if (res.kind === 'OK') {
      lines.push(
        [
          levelLabel,
          item.mark,
          item.qty,
          formatSnowType(item),
          item.roof_snow,
          item.span_ft,
          item.exposure,
          item.roof_trib_ft,
          item.floor_trib_ft,
          'OK',
          res.description,
          res.members,
          res.trimmers,
          res.kingStuds,
          `Row ${res.sourceRow}`,
          item.note ?? '',
        ]
          .map(csvCell)
          .join(',')
      );
    } else if (res.kind === 'ENGINEERED_OK') {
      lines.push(
        [
          levelLabel,
          item.mark,
          item.qty,
          formatSnowType(item),
          item.roof_snow,
          item.span_ft,
          item.exposure,
          item.roof_trib_ft,
          item.floor_trib_ft,
          `ENGINEERED NDS (${res.material}) — PE REVIEW`,
          res.description,
          res.members,
          res.trimmers,
          res.kingStuds,
          `NDS-2018 ASD (B:${(res.loads.bendingUtil * 100).toFixed(0)}% V:${(res.loads.shearUtil * 100).toFixed(0)}% D:${(res.loads.totalDeflUtil * 100).toFixed(0)}%)`,
          item.note ?? '',
        ]
          .map(csvCell)
          .join(',')
      );
    } else if (res.kind === 'ENGINEERED_EXCEEDED') {
      lines.push(
        [
          levelLabel,
          item.mark,
          item.qty,
          formatSnowType(item),
          item.roof_snow,
          item.span_ft,
          item.exposure,
          item.roof_trib_ft,
          item.floor_trib_ft,
          'CUSTOM PE REQUIRED (EXCEEDS PSL)',
          res.description,
          '-',
          '-',
          `${res.kingStuds} (reference only)`,
          'NDS-2018 ASD',
          item.note ?? '',
        ]
          .map(csvCell)
          .join(',')
      );
    } else if (res.kind === 'ENGINEERING_REQUIRED') {
      lines.push(
        [
          levelLabel,
          item.mark,
          item.qty,
          formatSnowType(item),
          item.roof_snow,
          item.span_ft,
          item.exposure,
          item.roof_trib_ft,
          item.floor_trib_ft,
          'ENGINEERING REQUIRED',
          'Engineering required: no prescriptive header for this case',
          '-',
          '-',
          `${res.kingStuds} (reference only)`,
          `Row ${res.sourceRow}`,
          item.note ?? '',
        ]
          .map(csvCell)
          .join(',')
      );
    } else {
      lines.push(
        [
          levelLabel,
          item.mark,
          item.qty,
          formatSnowType(item),
          item.roof_snow,
          item.span_ft,
          item.exposure,
          item.roof_trib_ft,
          item.floor_trib_ft,
          'NOT IN SCHEDULE',
          'Combination not in schedule',
          '-',
          '-',
          '-',
          '-',
          item.note ?? '',
        ]
          .map(csvCell)
          .join(',')
      );
    }
  }

  lines.push('');
  lines.push(
    ['Designed by:', '____________________________', 'Date:', '______________']
      .map(csvCell)
      .join(',')
  );
  lines.push(
    ['Checked by:', '____________________________', 'Date:', '______________']
      .map(csvCell)
      .join(',')
  );

  return lines.join('\r\n');
}

export function downloadScheduleCsv(state: ProjectState): void {
  const dateStr = formatExportDate();
  const csv = buildScheduleCsv(state, dateStr);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `header-schedule-${safeFileSlug(state.project.projectNumber || state.project.name)}-${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Draws a crisp vector header framing elevation schematic on the PDF page */
function drawHeaderSchematicPdf(
  doc: jsPDF,
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    mark: string;
    spanFt: number;
    openingHeightIn: number;
    trimmerCutIn: number;
    headerLabel: string;
    trimmers: number | null;
    kingStuds: number | null;
    isEng: boolean;
  }
): void {
  const { x, y, width, height, mark, spanFt, openingHeightIn, trimmerCutIn, headerLabel, trimmers, kingStuds, isEng } = opts;

  // Card border & header bar
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.7);
  doc.roundedRect(x, y, width, height, 3, 3, 'FD');

  doc.setFillColor(248, 250, 252);
  doc.rect(x, y, width, 16, 'F');
  doc.line(x, y + 16, x + width, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`3. HEADER FRAMING ELEVATION — ${mark}`, x + 8, y + 10.5);
  doc.setFont('courier', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Span ${spanFt}'-0"  |  RO ${formatFeetInches(openingHeightIn)}`, x + width - 8, y + 10.5, { align: 'right' });

  const kingCount = Math.max(0, Math.min(kingStuds ?? 1, 5));
  const trimCount = Math.max(0, Math.min(trimmers ?? 1, 4));
  const studW = 6.5;
  const kingBlockW = Math.max(1, kingCount) * studW;
  const trimBlockW = Math.max(1, trimCount) * studW;
  const openW = Math.max(130, Math.min(260, 120 + spanFt * 7));
  const totalW = openW + (kingBlockW + trimBlockW) * 2;
  const x0 = x + (width - totalW) / 2;

  const topPlateY = y + 34;
  const topPlateH = 6;
  const hdrY = topPlateY + topPlateH + 10;
  const hdrH = 26;
  const openY = hdrY + hdrH;
  const openH = Math.max(48, Math.min(72, height - 102));
  const botPlateY = openY + openH;
  const botPlateH = 5.5;

  const leftKingX = x0;
  const leftTrimX = x0 + kingBlockW;
  const openX = leftTrimX + trimBlockW;
  const rightTrimX = openX + openW;
  const rightKingX = rightTrimX + trimBlockW;

  // Top & bottom plates
  doc.setFillColor(226, 232, 240);
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.7);
  doc.rect(x0 - 14, topPlateY, totalW + 28, topPlateH, 'FD');
  doc.rect(x0 - 14, botPlateY, totalW + 28, botPlateH, 'FD');

  // Cripple studs
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.5);
  [0.2, 0.4, 0.6, 0.8].forEach((f) => {
    doc.rect(openX + f * openW - 2.2, topPlateY + topPlateH, 4.4, hdrY - (topPlateY + topPlateH), 'FD');
  });

  // King studs
  doc.setFillColor(203, 213, 225);
  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.6);
  for (let i = 0; i < kingCount; i++) {
    doc.rect(leftKingX + i * studW, topPlateY + topPlateH, studW - 0.8, botPlateY - (topPlateY + topPlateH), 'FD');
    doc.rect(rightKingX + i * studW, topPlateY + topPlateH, studW - 0.8, botPlateY - (topPlateY + topPlateH), 'FD');
  }

  // Trimmers / jack studs
  doc.setFillColor(253, 230, 138);
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.6);
  for (let i = 0; i < trimCount; i++) {
    doc.rect(leftTrimX + i * studW, openY, studW - 0.8, openH, 'FD');
    doc.rect(rightTrimX + i * studW, openY, studW - 0.8, openH, 'FD');
  }

  // Header beam
  if (isEng) {
    doc.setFillColor(254, 226, 226);
    doc.setDrawColor(185, 28, 28);
    doc.setTextColor(185, 28, 28);
  } else {
    doc.setFillColor(220, 252, 231);
    doc.setDrawColor(21, 128, 61);
    doc.setTextColor(21, 128, 61);
  }
  doc.setLineWidth(1.1);
  doc.rect(leftTrimX, hdrY, openW + trimBlockW * 2, hdrH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(headerLabel || 'ENGINEERED HEADER', openX + openW / 2, hdrY + hdrH / 2 + 3.2, { align: 'center' });

  // Rough Opening
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.7);
  doc.rect(openX, openY, openW, openH, 'FD');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.5);
  doc.line(openX, openY, openX + openW, openY + openH);
  doc.line(openX + openW, openY, openX, openY + openH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('OPENING (RO)', openX + openW / 2, openY + openH / 2 - 2, { align: 'center' });
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${spanFt}'-0" W x ${formatFeetInches(openingHeightIn)} H`, openX + openW / 2, openY + openH / 2 + 8, { align: 'center' });

  // Span dimension line
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(openX, topPlateY - 8, openX + openW, topPlateY - 8);
  doc.line(openX, topPlateY - 12, openX, topPlateY - 4);
  doc.line(openX + openW, topPlateY - 12, openX + openW, topPlateY - 4);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`SPAN = ${spanFt}'-0"`, openX + openW / 2, topPlateY - 10.5, { align: 'center' });

  // Legend
  const ly = y + height - 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setFillColor(203, 213, 225);
  doc.setDrawColor(51, 65, 85);
  doc.rect(x + 14, ly - 5.5, 8, 6, 'FD');
  doc.setTextColor(51, 65, 85);
  doc.text(`King Studs: ${kingStuds ?? '-'} ea side`, x + 26, ly);

  doc.setFillColor(253, 230, 138);
  doc.setDrawColor(180, 83, 9);
  doc.rect(x + 138, ly - 5.5, 8, 6, 'FD');
  doc.setTextColor(146, 64, 14);
  doc.text(`Trimmers: ${trimmers ?? '-'} ea side (cut ${formatFeetInches(trimmerCutIn)})`, x + 150, ly);

  if (isEng) {
    doc.setFillColor(254, 226, 226);
    doc.setDrawColor(185, 28, 28);
    doc.setTextColor(185, 28, 28);
  } else {
    doc.setFillColor(220, 252, 231);
    doc.setDrawColor(21, 128, 61);
    doc.setTextColor(21, 128, 61);
  }
  doc.rect(x + 328, ly - 5.5, 8, 6, 'FD');
  doc.text('Designed Header', x + 340, ly);
}

/**
 * Generates a full multi-page PDF report:
 * - Page 1: Whole schedule table sorted level-wise
 * - Pages 2..N: One dedicated sheet per header with schematic image, inputs, and result
 */
export function downloadFullReportPdf(state: ProjectState): void {
  const dateStr = formatExportDate();
  const sortedItems = sortItemsByLevel(state.items);
  if (sortedItems.length === 0) return;
  const totalPages = 1 + sortedItems.length;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;

  // PAGE 1: Whole Level-Wise Summary Schedule
  doc.setDrawColor(185, 178, 164);
  doc.setLineWidth(1);
  doc.rect(28, 28, pageWidth - 56, pageHeight - 56);

  doc.setFillColor(30, 77, 107);
  doc.rect(margin, 42, contentWidth, 46, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('HEADER SCHEDULE — SUMMARY LIST', margin + 12, 62);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(220, 232, 240);
  doc.text(projectDisplayLabel(state), margin + 12, 77);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`SHEET 1 OF ${totalPages}`, pageWidth - margin - 12, 62, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(220, 232, 240);
  doc.text(`Date: ${dateStr}`, pageWidth - margin - 12, 77, { align: 'right' });

  autoTable(doc, {
    startY: 102,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 7.5 },
    styles: { fontSize: 7.2, cellPadding: 4, textColor: [24, 33, 43], overflow: 'linebreak' },
    head: [['Pg', 'Level', 'Mark', 'Qty', 'Span', 'RO', 'Trib (R/F)', 'Snow', 'Designed Header', 'Trim', 'Kings', 'Status']],
    body: sortedItems.map((it, i) => {
      const r = resolveHeader({
        exposure: it.exposure,
        span_ft: it.span_ft,
        roof_trib_ft: it.roof_trib_ft,
        floor_trib_ft: it.floor_trib_ft,
        roof_snow: it.roof_snow,
      });
      const roIn = it.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN;
      return [
        String(i + 2),
        it.level?.trim() || '—',
        it.mark,
        String(it.qty),
        `${it.span_ft}'`,
        formatFeetInches(roIn),
        `${it.roof_trib_ft}' / ${it.floor_trib_ft}'`,
        `${it.roof_snow} psf`,
        r.kind === 'OK' || r.kind === 'ENGINEERED_OK' ? r.description : 'Eng. Req.',
        r.kind === 'OK' || r.kind === 'ENGINEERED_OK' ? String(r.trimmers) : '—',
        r.kind === 'NOT_FOUND' ? '—' : String(r.kingStuds),
        r.kind === 'OK' ? 'OK' : r.kind === 'ENGINEERED_OK' ? 'NDS' : 'ENG',
      ];
    }),
  });

  // FOLLOWING PAGES: 1 page per header with Schematic, Inputs, and Result
  sortedItems.forEach((item, index) => {
    doc.addPage();

    const pageNum = index + 2;
    const res = resolveHeader({
      exposure: item.exposure,
      span_ft: item.span_ft,
      roof_trib_ft: item.roof_trib_ft,
      floor_trib_ft: item.floor_trib_ft,
      roof_snow: item.roof_snow,
    });

    const isEngineered = res.kind === 'ENGINEERED_OK' || res.kind === 'ENGINEERED_EXCEEDED';

    // Helper for strict wrapped text inside a given maxWidth
    const writeWrapped = (
      text: string,
      x: number,
      y: number,
      maxWidth: number,
      lineHeight: number
    ): number => {
      const lines = doc.splitTextToSize(text, maxWidth) as string[];
      lines.forEach((line, idx) => {
        doc.text(line, x, y + idx * lineHeight);
      });
      return y + lines.length * lineHeight;
    };

    const getLastTableY = (fallback: number): number => {
      const maybe = doc as unknown as { lastAutoTable?: { finalY: number } };
      return maybe.lastAutoTable?.finalY ?? fallback;
    };

    // Outer drafting border
    doc.setDrawColor(185, 178, 164);
    doc.setLineWidth(1);
    doc.rect(28, 28, pageWidth - 56, pageHeight - 56);

    // Top title block
    doc.setFillColor(30, 77, 107);
    doc.rect(margin, 42, contentWidth, 46, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text('HEADER DESIGN CALCULATION SHEET', margin + 12, 62);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(220, 232, 240);
    doc.text(
      isEngineered
        ? 'US Single-Family, Timber Framed (CO) - NDS-2018 ASD Preliminary Sizing'
        : 'US Single-Family, Timber Framed (CO) - Exact Table Lookup (header_table.csv)',
      margin + 12,
      77
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`SHEET ${pageNum} OF ${totalPages}`, pageWidth - margin - 12, 62, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(220, 232, 240);
    const levelTag = item.level?.trim() ? `LEVEL: ${item.level.trim().toUpperCase()}  |  ` : '';
    doc.text(`${levelTag}MARK: ${item.mark}`, pageWidth - margin - 12, 77, { align: 'right' });

    // Project metadata grid
    autoTable(doc, {
      startY: 100,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: {
        fontSize: 8.6,
        cellPadding: 5,
        lineColor: [212, 208, 198],
        lineWidth: 0.7,
        textColor: [24, 33, 43],
        overflow: 'linebreak',
      },
      body: [
        [
          { content: `Project Number:\n${state.project.projectNumber || '-'}`, styles: { fontStyle: 'bold' } },
          { content: `Project Name:\n${state.project.name || '-'}`, styles: { fontStyle: 'bold' } },
          { content: `Date:\n${dateStr}` },
        ],
        [
          { content: `Designer:\n${state.project.designer || '-'}` },
          { content: `Address:\n${state.project.address || '-'}` },
          { content: `Data Version:\n${HEADER_DATASET.meta.version}` },
        ],
      ],
      columnStyles: {
        0: { cellWidth: contentWidth * 0.27 },
        1: { cellWidth: contentWidth * 0.49 },
        2: { cellWidth: contentWidth * 0.24 },
      },
    });

    // Section 1: Header Input Parameters
    const inputsTitleY = getLastTableY(165) + 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(30, 77, 107);
    doc.text('1. HEADER INPUT PARAMETERS', margin, inputsTitleY);

    const snowTypeLabel =
      item.snowType === 'heated'
        ? 'Heated Roof Snow'
        : item.snowType === 'unheated'
          ? 'Unheated Roof Snow'
          : 'Custom Snow Load';

    autoTable(doc, {
      startY: inputsTitleY + 6,
      margin: { left: margin, right: margin },
      theme: 'grid',
      head: [['Parameter', 'Value', 'Source / Basis']],
      headStyles: {
        fillColor: [241, 238, 231],
        textColor: [24, 33, 43],
        fontSize: 8,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 8.4,
        cellPadding: 4.5,
        lineColor: [212, 208, 198],
        lineWidth: 0.7,
        textColor: [24, 33, 43],
        overflow: 'linebreak',
      },
      body: [
        ['Header Mark / Quantity', `${item.mark} (Qty: ${item.qty})`, 'Entered per header'],
        ['Header Span', `${item.span_ft} ft`, 'Entered per header'],
        [
          'Opening Height / Trimmer Cut',
          `RO ${formatFeetInches(item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN)} -> Cut ${formatFeetInches(computeTrimmerCutLengthIn(item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN))}`,
          'RO - 1.5" bottom plate',
        ],
        ['Roof Snow Condition', snowTypeLabel, 'Selected per header'],
        ['Applied Roof Snow Load (S)', `${item.roof_snow} psf`, isEngineered ? 'NDS-2018 ASD mode' : 'header_table.csv'],
        ['Roof Live Load (Lr)', '20 psf (non-concurrent with S)', 'ASCE 7 ASD 2.4.1'],
        [
          'Wind Exposure Category',
          `Exposure ${item.exposure}${item.exposure === 'D' ? ' (PE req)' : ''}`,
          'IRC 2018 Table R602.7.5',
        ],
        ['Roof / Floor Tributary', `${item.roof_trib_ft} ft / ${item.floor_trib_ft} ft`, 'Entered per header'],
        [
          'Ext. Wall Height on Header',
          `${item.wall_height_ft ?? 0} ft${(item.wall_height_ft ?? 0) > 0 ? ` (+${(item.wall_height_ft ?? 0) * 15} plf dead)` : ''}`,
          '15 psf (2x6 wall, conservative)',
        ],
      ],
      columnStyles: {
        0: { cellWidth: contentWidth * 0.34, fontStyle: 'bold' },
        1: { cellWidth: contentWidth * 0.38 },
        2: { cellWidth: contentWidth * 0.28, textColor: [90, 100, 114] },
      },
    });

    // Section 2: Design Result
    const resultBoxY = getLastTableY(390) + 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(30, 77, 107);
    doc.text(
      isEngineered
        ? '2. PRELIMINARY ENGINEERED RESULT (NDS-2018 ASD)'
        : '2. SCHEDULE LOOKUP RESULT (EXACT MATCH)',
      margin,
      resultBoxY
    );

    const boxTop = resultBoxY + 7;
    const innerPad = 14;
    const innerWidth = contentWidth - innerPad * 2;
    const boxHeight = isEngineered ? 174 : 138;

    if (res.kind === 'OK' || res.kind === 'ENGINEERED_OK') {
      const isEngOk = res.kind === 'ENGINEERED_OK';
      doc.setFillColor(isEngOk ? 243 : 248, isEngOk ? 248 : 250, isEngOk ? 252 : 248);
      doc.setDrawColor(isEngOk ? 183 : 187, isEngOk ? 213 : 247, isEngOk ? 232 : 208);
      doc.setLineWidth(1.2);
      doc.roundedRect(margin, boxTop, contentWidth, boxHeight, 5, 5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      if (isEngOk) {
        doc.setTextColor(30, 77, 107);
        doc.text(`ENGINEERED NDS (${res.material}) - PE REVIEW REQUIRED`, margin + innerPad, boxTop + 19);
      } else {
        doc.setTextColor(20, 83, 45);
        doc.text('STATUS: SCHEDULE MATCH (OK)', margin + innerPad, boxTop + 19);
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        res.kind === 'OK' ? '' : '2-ply preferred for insulation',
        pageWidth - margin - innerPad,
        boxTop + 19,
        { align: 'right' }
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        isEngOk ? 'SELECTED HEADER MEMBER' : 'REQUIRED HEADER (AS WRITTEN IN SCHEDULE)',
        margin + innerPad,
        boxTop + 37
      );

      doc.setFont('courier', 'bold');
      doc.setFontSize(17);
      doc.setTextColor(23, 33, 43);
      doc.text(res.description, margin + innerPad, boxTop + 59);

      const gap = 10;
      const mWidth = (innerWidth - gap * 2) / 3;
      const mY = boxTop + 72;
      const mH = 44;

      const metrics = [
        {
          label: 'MEMBERS',
          value: String(res.members),
          sub: isEngOk ? (res.material ?? '') : res.members === 1 ? 'Single' : `${res.members} identical`,
        },
        {
          label: 'MIN TRIMMERS (EA)',
          value: String(res.trimmers),
          sub: isEngOk
            ? `Cut ${formatFeetInches(res.loads.trimmerCutLengthIn)}`
            : `Cut ${formatFeetInches(computeTrimmerCutLengthIn(item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN))}`,
        },
        {
          label: `KING STUDS (EXP ${res.exposure})`,
          value: String(res.kingStuds),
          sub: isEngOk && res.exposureDWarning ? 'Exp C min ref' : 'IRC R602.7.5',
        },
      ];

      metrics.forEach((m, i) => {
        const x = margin + innerPad + i * (mWidth + gap);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(216, 211, 200);
        doc.setLineWidth(0.7);
        doc.roundedRect(x, mY, mWidth, mH, 4, 4, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.4);
        doc.setTextColor(100, 116, 139);
        doc.text(m.label, x + 8, mY + 12);

        doc.setFont('courier', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(23, 33, 43);
        doc.text(m.value, x + 8, mY + 31);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(100, 116, 139);
        doc.text(m.sub, x + mWidth - 7, mY + 30, { align: 'right' });
      });

      if (isEngOk) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(7.1);
        doc.setTextColor(45, 55, 68);
        const line1 = `B/V Combo: ${res.loads.governingComboLabel} (CD=${res.loads.governingCd}) | R=${Math.round(res.loads.reactionLbs).toLocaleString()} lb (${res.loads.reactionComboLabel})`;
        const line2 = `Trimmer Gov: ${res.loads.trimmerGoverningMode} | Bearing: ${(res.loads.bearingUtil * 100).toFixed(0)}% (405 psi) | Buckle (Cp=${res.loads.trimmerCp.toFixed(2)}): ${(res.loads.trimmerBucklingUtil * 100).toFixed(0)}%`;
        const line3 = `Header Util: Bending ${(res.loads.bendingUtil * 100).toFixed(0)}% | Shear ${(res.loads.shearUtil * 100).toFixed(0)}% | Snow Defl ${(res.loads.snowDeflUtil * 100).toFixed(0)}% | Total Defl ${(res.loads.totalDeflUtil * 100).toFixed(0)}%`;
        let uy = boxTop + 131;
        uy = writeWrapped(line1, margin + innerPad, uy, innerWidth, 11);
        uy = writeWrapped(line2, margin + innerPad, uy + 2, innerWidth, 11);
        writeWrapped(line3, margin + innerPad, uy + 2, innerWidth, 11);
      }
    } else if (res.kind === 'ENGINEERING_REQUIRED' || res.kind === 'ENGINEERED_EXCEEDED') {
      doc.setFillColor(254, 243, 242);
      doc.setDrawColor(254, 205, 202);
      doc.setLineWidth(1.2);
      doc.roundedRect(margin, boxTop, contentWidth, boxHeight, 5, 5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(180, 35, 24);
      doc.text(
        res.kind === 'ENGINEERED_EXCEEDED'
          ? 'STATUS: EXCEEDS CATALOG - CUSTOM PE DESIGN REQUIRED'
          : 'STATUS: ENGINEERING REQUIRED',
        margin + innerPad,
        boxTop + 22
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(180, 35, 24);
      writeWrapped(
        res.kind === 'ENGINEERED_EXCEEDED'
          ? 'Exceeds HF #2, 2.0E LVL & 2.0E PSL catalog'
          : 'Engineering required: no prescriptive header for this case',
        margin + innerPad,
        boxTop + 48,
        innerWidth,
        15
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      writeWrapped(
        res.kind === 'ENGINEERED_EXCEEDED'
          ? `Governing End Reaction: ${Math.round(res.loads.reactionLbs).toLocaleString()} lb (${res.loads.reactionComboLabel})`
          : 'Header Size: -      Members: -      Trimmer Studs: -',
        margin + innerPad,
        boxTop + 78,
        innerWidth,
        12
      );
      writeWrapped(
        `Exterior King Studs (Exposure ${res.exposure}): ${res.kingStuds} (reference only, IRC R602.7.5)`,
        margin + innerPad,
        boxTop + 98,
        innerWidth,
        12
      );
      doc.setFontSize(7.8);
      writeWrapped(
        'Submit this opening to a licensed structural engineer for project-specific design.',
        margin + innerPad,
        boxTop + 120,
        innerWidth,
        11
      );
    } else {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
      doc.setLineWidth(1.2);
      doc.roundedRect(margin, boxTop, contentWidth, boxHeight, 5, 5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(146, 64, 14);
      doc.text('STATUS: NOT IN SCHEDULE', margin + innerPad, boxTop + 26);
      doc.setFontSize(14);
      doc.text('Combination not in schedule', margin + innerPad, boxTop + 60);
    }

    // Section 3: Header Framing Elevation schematic
    const schematicY = boxTop + boxHeight + 14;
    const schematicH = 148;
    drawHeaderSchematicPdf(doc, {
      x: margin,
      y: schematicY,
      width: contentWidth,
      height: schematicH,
      mark: item.mark,
      spanFt: item.span_ft,
      openingHeightIn: item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN,
      trimmerCutIn: computeTrimmerCutLengthIn(item.opening_height_in ?? DEFAULT_OPENING_HEIGHT_IN),
      headerLabel: res.kind === 'OK' || res.kind === 'ENGINEERED_OK' ? res.description : 'ENGINEERING REQUIRED',
      trimmers: res.kind === 'OK' || res.kind === 'ENGINEERED_OK' ? res.trimmers : null,
      kingStuds: res.kind === 'NOT_FOUND' ? null : res.kingStuds,
      isEng: res.kind === 'ENGINEERING_REQUIRED' || res.kind === 'ENGINEERED_EXCEEDED',
    });

    // Section 4: Design Criteria (wrapped strictly inside contentWidth)
    const critY = schematicY + schematicH + 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(30, 77, 107);
    doc.text('4. DESIGN CRITERIA & NOTES', margin, critY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(45, 55, 68);
    let cy = critY + 13;
    const critMaxY = pageHeight - 108;

    const noteLines: string[] = [
      ...DESIGN_CRITERIA.map((c) => `- ${c}`),
      '- Roof live load Lr = 20 psf checked non-concurrent with snow load S (ASCE 7 ASD 2.4.1).',
    ];
    if (isEngineered) {
      noteLines.push(
        '- Preliminary NDS sizing: verify manufacturer ICC-ES values and obtain licensed PE stamp.'
      );
    }
    if (res.kind === 'ENGINEERED_OK' && res.exposureDWarning) {
      noteLines.push(
        '- WARNING: Exposure D is not in prescriptive IRC Table R602.7.5; PE wind check required.'
      );
    }
    if (res.kind === 'ENGINEERED_OK' && res.loads.beamStabilityWarning) {
      noteLines.push(
        `- LATERAL SUPPORT (NDS 3.3.3): d/b = ${res.loads.depthToWidthRatio.toFixed(2)} (> 4.0); brace compression edge.`
      );
    }
    if (item.note) {
      noteLines.push(`Opening Note: ${item.note}`);
    }

    for (const n of noteLines) {
      if (cy > critMaxY) break;
      const isWarn = n.startsWith('- WARNING:') || n.startsWith('- LATERAL SUPPORT');
      doc.setFont('helvetica', isWarn ? 'bold' : 'normal');
      doc.setTextColor(isWarn ? 180 : 45, isWarn ? 35 : 55, isWarn ? 24 : 68);
      cy = writeWrapped(n, margin + 4, cy, contentWidth - 8, 10.5);
    }

    // Signature lines (clean balanced geometry inside margin..pageWidth-margin)
    const sigTop = pageHeight - 74;
    doc.setDrawColor(180, 184, 192);
    doc.setLineWidth(0.7);
    doc.line(margin, sigTop - 16, pageWidth - margin, sigTop - 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(45, 55, 68);

    // Left signature block: margin .. margin+252
    doc.text('Designed by:', margin, sigTop);
    doc.line(margin + 54, sigTop + 2, margin + 174, sigTop + 2);
    doc.text('Date:', margin + 182, sigTop);
    doc.line(margin + 206, sigTop + 2, margin + 252, sigTop + 2);

    // Right signature block: pageWidth-margin-252 .. pageWidth-margin
    const rightX = pageWidth - margin - 252;
    doc.text('Checked by:', rightX, sigTop);
    doc.line(rightX + 52, sigTop + 2, rightX + 174, sigTop + 2);
    doc.text('Date:', rightX + 182, sigTop);
    doc.line(rightX + 206, sigTop + 2, pageWidth - margin, sigTop + 2);

    // Footer
    doc.setFontSize(7.1);
    doc.setTextColor(120, 130, 142);
    doc.text(
      `Project: ${projectDisplayLabel(state)}  |  ${HEADER_DATASET.meta.version}`,
      margin,
      pageHeight - 38
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, pageHeight - 38, {
      align: 'right',
    });
  });

  doc.save(
    `header-calc-report-${safeFileSlug(state.project.projectNumber || state.project.name)}-${totalPages}pages-${dateStr}.pdf`
  );
}

/**
 * Generates a compact landscape summary table PDF (all headers in one table).
 */
export function downloadSchedulePdf(state: ProjectState): void {
  const dateStr = formatExportDate();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(24, 33, 43);
  doc.text('HEADER SCHEDULE SUMMARY', margin, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 92, 106);
  doc.text(
    'US Single-Family, Timber Framed (Colorado)  •  0–70 psf Lookup / 80–150 psf NDS-2018 ASD',
    margin,
    56
  );

  doc.text(`Date: ${dateStr}`, pageWidth - margin, 42, { align: 'right' });
  doc.text(`Data Version: ${HEADER_DATASET.meta.version}`, pageWidth - margin, 56, {
    align: 'right',
  });

  doc.setDrawColor(200, 196, 188);
  doc.setLineWidth(1);
  doc.line(margin, 65, pageWidth - margin, 65);

  const leftColWidth = (pageWidth - margin * 2) * 0.44;
  const rightColX = margin + leftColWidth + 24;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 77, 107);
  doc.text('PROJECT INFORMATION', margin, 81);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(24, 33, 43);
  doc.text(`Project #: ${state.project.projectNumber || '—'}`, margin, 95);
  doc.text(`Project: ${state.project.name || '—'}`, margin, 108);
  doc.text(
    `Snow Loads: Heated ${state.project.heatedSnow} psf  |  Unheated ${state.project.unheatedSnow} psf`,
    margin,
    121
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 77, 107);
  doc.text('DESIGN CRITERIA', rightColX, 81);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(45, 55, 68);
  let criteriaY = 93;
  for (const criterion of DESIGN_CRITERIA) {
    doc.text(`• ${criterion}`, rightColX, criteriaY);
    criteriaY += 10.5;
  }

  const sortedItems = sortItemsByLevel(state.items);
  const bodyRows = sortedItems.map((item) => {
    const levelLabel = item.level?.trim() || '—';
    const res = resolveHeader({
      exposure: item.exposure,
      span_ft: item.span_ft,
      roof_trib_ft: item.roof_trib_ft,
      floor_trib_ft: item.floor_trib_ft,
      roof_snow: item.roof_snow,
    });

    if (res.kind === 'OK') {
      return [
        levelLabel,
        item.mark,
        String(item.qty),
        formatSnowType(item),
        String(item.roof_snow),
        String(item.span_ft),
        item.exposure,
        res.description,
        String(res.members),
        String(res.trimmers),
        String(res.kingStuds),
        `Row ${res.sourceRow}`,
      ];
    }

    if (res.kind === 'ENGINEERED_OK') {
      return [
        levelLabel,
        item.mark,
        String(item.qty),
        formatSnowType(item),
        String(item.roof_snow),
        String(item.span_ft),
        item.exposure,
        res.description,
        String(res.members),
        String(res.trimmers),
        String(res.kingStuds),
        'NDS (PE)',
      ];
    }

    if (res.kind === 'ENGINEERING_REQUIRED' || res.kind === 'ENGINEERED_EXCEEDED') {
      return [
        levelLabel,
        item.mark,
        String(item.qty),
        formatSnowType(item),
        String(item.roof_snow),
        String(item.span_ft),
        item.exposure,
        res.kind === 'ENGINEERED_EXCEEDED'
          ? 'Exceeds PSL — Custom PE'
          : 'ENGINEERING REQUIRED',
        '—',
        '—',
        `${res.kingStuds} (ref)`,
        res.kind === 'ENGINEERING_REQUIRED' ? `Row ${res.sourceRow}` : 'NDS',
      ];
    }

    return [
      levelLabel,
      item.mark,
      String(item.qty),
      formatSnowType(item),
      String(item.roof_snow),
      String(item.span_ft),
      item.exposure,
      'Combination not in schedule',
      '—',
      '—',
      '—',
      '—',
    ];
  });

  const rowStatuses = sortedItems.map(
    (item) =>
      resolveHeader({
        exposure: item.exposure,
        span_ft: item.span_ft,
        roof_trib_ft: item.roof_trib_ft,
        floor_trib_ft: item.floor_trib_ft,
        roof_snow: item.roof_snow,
      }).kind
  );

  autoTable(doc, {
    startY: 150,
    margin: { left: margin, right: margin, bottom: 72 },
    head: [
      [
        'Level',
        'Mark',
        'Qty',
        'Snow\nType',
        'Snow\n(psf)',
        'Span\n(ft)',
        'Exp',
        'Header (description)',
        'Members',
        'Trimmers',
        'King\nStuds',
        'Basis',
      ],
    ],
    body: bodyRows.length
      ? bodyRows
      : [['—', '—', '—', '—', '—', '—', '—', 'No headers added to report.', '—', '—', '—', '—']],
    theme: 'grid',
    styles: {
      fontSize: 8.2,
      cellPadding: 4.5,
      lineColor: [210, 206, 198],
      lineWidth: 0.6,
      textColor: [24, 33, 43],
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 77, 107],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'center',
    },
    didParseCell(data) {
      if (data.section === 'body') {
        const status = rowStatuses[data.row.index];
        if (status === 'ENGINEERING_REQUIRED' || status === 'ENGINEERED_EXCEEDED') {
          data.cell.styles.fillColor = [254, 243, 242];
          data.cell.styles.textColor = [180, 35, 24];
          if (data.column.index === 7) data.cell.styles.fontStyle = 'bold';
        } else if (status === 'ENGINEERED_OK') {
          data.cell.styles.fillColor = [233, 241, 246];
          data.cell.styles.textColor = [30, 77, 107];
        } else if (status === 'NOT_FOUND') {
          data.cell.styles.fillColor = [255, 250, 235];
          data.cell.styles.textColor = [146, 64, 14];
        }
      }
    },
    didDrawPage() {
      const sigY = pageHeight - 40;
      doc.setDrawColor(130, 138, 148);
      doc.setLineWidth(0.7);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(45, 55, 68);

      doc.text('Designed by:', margin, sigY);
      doc.line(margin + 56, sigY + 2, margin + 235, sigY + 2);
      doc.text('Date:', margin + 247, sigY);
      doc.line(margin + 272, sigY + 2, margin + 350, sigY + 2);

      const rightStart = pageWidth / 2 + 20;
      doc.text('Checked by:', rightStart, sigY);
      doc.line(rightStart + 54, sigY + 2, rightStart + 233, sigY + 2);
      doc.text('Date:', rightStart + 245, sigY);
      doc.line(rightStart + 270, sigY + 2, pageWidth - margin, sigY + 2);
    },
  });

  doc.save(
    `header-schedule-summary-${safeFileSlug(state.project.projectNumber || state.project.name)}-${dateStr}.pdf`
  );
}
