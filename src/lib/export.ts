import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getDesignCriteria } from './constants';
import {
  calcBoundaryPost,
  calcGridLine,
  calcLrp,
  calcSeismicLoads,
  calcShearCapacities,
  calcWindPressure,
  computeAxisTributaries,
  getFoundationCheck,
  type GridLineResult,
} from './calculations';
import type { GridLineItem, LateralProjectState } from './types';

function safeSlug(s: string): string {
  return (
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'lateral-calcs'
  );
}

function fmt(n: number | null | undefined, d = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
}

function drawHeader(doc: jsPDF, state: LateralProjectState, subtitle: string, pageNum: number, totalPages: number) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, w, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const titlePrefix = state.project.firmName?.trim()
    ? `${state.project.firmName.trim().toUpperCase()} — `
    : '';
  doc.text(`${titlePrefix}LATERAL CALCS`, 14, 8.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(subtitle, 14, 14);
  const rightTop = `${state.project.projectNumber || ''} ${state.project.name || ''}  |  Page ${pageNum} of ${totalPages}`;
  doc.text(rightTop, w - 14, 8.5, { align: 'right' });
  const stampBits = [
    state.project.engineerInitials?.trim() ? `By: ${state.project.engineerInitials.trim()}` : '',
    state.project.licenseNumber?.trim() ? state.project.licenseNumber.trim() : '',
    state.project.revisionDate?.trim() ? state.project.revisionDate.trim() : '',
  ].filter(Boolean);
  if (stampBits.length > 0) {
    doc.setFontSize(7.2);
    doc.text(stampBits.join('  ·  '), w - 14, 14, { align: 'right' });
  }
  doc.setTextColor(15, 23, 42);
}

function drawGridSchematics(
  doc: jsPDF,
  state: LateralProjectState,
  gl: GridLineItem,
  res: GridLineResult,
  startY: number
): number {
  const boxH = 34;
  const planX = 14;
  const planW = 58;
  const elevX = planX + planW + 6;
  const elevW = 124;

  const extractTag = (name: string) => {
    const m = name.match(/\bGRID\s+([A-Z0-9]+)\b/i);
    return m ? m[1].toUpperCase() : name.trim().toUpperCase();
  };
  const activeTag = extractTag(gl.name);

  // LEFT BOX: Vector Mini Grid Plan
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(planX, startY, planW, boxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('GRID PLAN', planX + 2.5, startY + 4);

  const hSum = computeAxisTributaries(state.gridPlan.horizontalGrids);
  const vSum = computeAxisTributaries(state.gridPlan.verticalGrids);
  const padL = 8;
  const padR = 5;
  const padT = 9;
  const padB = 5;
  const dw = planW - padL - padR;
  const dh = boxH - padT - padB;
  const totX = Math.max(vSum.totalSpanFt, 1);
  const totY = Math.max(hSum.totalSpanFt, 1);

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.rect(planX + padL, startY + padT, dw, dh);

  hSum.items.forEach((h) => {
    const y = startY + padT + (h.positionFt / totY) * dh;
    const isAct = h.label.trim().toUpperCase() === activeTag;
    doc.setDrawColor(isAct ? 2 : 148, isAct ? 132 : 163, isAct ? 199 : 184);
    doc.setLineWidth(isAct ? 0.8 : 0.25);
    doc.line(planX + padL, y, planX + padL + dw, y);
    if (isAct) {
      doc.setFillColor(234, 88, 12);
      doc.circle(planX + padL + 1, y, 0.9, 'F');
      doc.circle(planX + padL + dw - 1, y, 0.9, 'F');
    }
    doc.setFont('helvetica', isAct ? 'bold' : 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(isAct ? 2 : 71, isAct ? 132 : 85, isAct ? 199 : 105);
    doc.text(h.label, planX + padL - 2.2, y + 1.5, { align: 'right' });
  });

  vSum.items.forEach((v) => {
    const x = planX + padL + (v.positionFt / totX) * dw;
    const isAct = v.label.trim().toUpperCase() === activeTag;
    doc.setDrawColor(isAct ? 2 : 148, isAct ? 132 : 163, isAct ? 199 : 184);
    doc.setLineWidth(isAct ? 0.8 : 0.25);
    doc.line(x, startY + padT, x, startY + padT + dh);
    if (isAct) {
      doc.setFillColor(234, 88, 12);
      doc.circle(x, startY + padT + 1, 0.9, 'F');
      doc.circle(x, startY + padT + dh - 1, 0.9, 'F');
    }
    doc.setFont('helvetica', isAct ? 'bold' : 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(isAct ? 2 : 71, isAct ? 132 : 85, isAct ? 199 : 105);
    doc.text(v.label, x, startY + padT - 1.5, { align: 'center' });
  });

  // RIGHT BOX: Vector Shear Wall Elevation Schematic
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.25);
  doc.roundedRect(elevX, startY, elevW, boxH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('ELEVATION SCHEMATIC (ORANGE = HDUE / STRAP)', elevX + 2.5, startY + 4);

  const items = [
    ...res.perfWalls.map((w, i) => ({
      label: `P${i + 1}`,
      sw: w.swCode,
      lenFt: Math.max(1, w.perfLengthFt),
      isPerf: true,
    })),
    ...res.segWalls.map((w, i) => ({
      label: `S${i + 1}`,
      sw: w.swCode,
      lenFt: Math.max(1, w.lengthFt),
      isPerf: false,
    })),
  ];

  const baseY = startY + boxH - 6.5;
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.35);
  doc.line(elevX + 4, baseY, elevX + elevW - 4, baseY);

  if (items.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('No shear walls assigned', elevX + elevW / 2, startY + boxH / 2 + 2, { align: 'center' });
  } else {
    const gap = 4;
    const availW = elevW - 12 - gap * Math.max(0, items.length - 1);
    const totalLen = items.reduce((s, it) => s + it.lenFt, 0);
    let cx = elevX + 6;
    const wallH = 16;

    items.forEach((it) => {
      const wMm = Math.max(12, (it.lenFt / Math.max(totalLen, 1)) * availW);
      if (it.isPerf) {
        doc.setFillColor(224, 242, 254);
        doc.setDrawColor(3, 105, 161);
      } else {
        doc.setFillColor(204, 251, 241);
        doc.setDrawColor(15, 118, 110);
      }
      doc.setLineWidth(0.4);
      doc.rect(cx, baseY - wallH, wMm, wallH, 'FD');

      // Orange HDUE hold-down markers at both ends
      doc.setFillColor(234, 88, 12);
      doc.circle(cx + 1.2, baseY - 1.5, 1.0, 'F');
      doc.circle(cx + wMm - 1.2, baseY - 1.5, 1.0, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(15, 23, 42);
      doc.text(`${it.label} (${it.sw})`, cx + wMm / 2, baseY - wallH / 2 - 0.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(`${fmt(it.lenFt, 0)}'`, cx + wMm / 2, baseY + 3.5, { align: 'center' });

      cx += wMm + gap;
    });
  }

  doc.setTextColor(15, 23, 42);
  doc.setLineWidth(0.2);
  return startY + boxH + 5;
}

export function downloadFullLateralPdf(state: LateralProjectState): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const windRes = calcWindPressure(state.wind, state.project.asceEdition);
  const seisRes = calcSeismicLoads(state.seismic, state.project.asceEdition);
  const caps = calcShearCapacities(state.shearConfig);
  const designCriteria = getDesignCriteria(
    state.project.buildingCode,
    state.project.asceEdition,
    state.project.sdpwsEdition
  );
  const totalPages = state.gridLines.length > 0 ? 2 + state.gridLines.length : 1;

  // PAGE 1: Summary, Wind, Seismic, Capacities
  drawHeader(doc, state, 'Project Summary, Wind Pressure, Seismic Story Shear & Shear Wall Capacities', 1, totalPages);

  let y = 26;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PROJECT INFORMATION', 14, y);
  y += 3;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    body: [
      ['Project #', state.project.projectNumber || '—', 'Project Name', state.project.name || '—'],
      ['Address', state.project.address || '—', 'Designer', state.project.designer || '—'],
      ['Date', state.project.date || new Date().toISOString().slice(0, 10), 'Stories / SDC', `${state.seismic.stories} / SDC ${state.seismic.sdc}`],
    ],
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('WIND & SEISMIC DESIGN SUMMARY', 14, y);
  y += 3;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    head: [['Wind Parameter', 'Value', 'Seismic Parameter', 'Value']],
    body: [
      ['Wind Speed, V', `${state.wind.windSpeedMph} mph`, 'Sds (g) / Ie', `${state.seismic.sds} / ${seisRes.importanceIe.toFixed(2)}`],
      ['Exposure / Enclosure', `Exp ${state.wind.exposure} / ${state.wind.enclosure}`, 'Height Factor F / R', `${seisRes.heightFactorF} / ${seisRes.responseModR}${seisRes.csMinApplied ? ' (min Cs)' : ''}`],
      ['Kz / Ke / qz', `${fmt(windRes.kz, 3)} / ${fmt(windRes.ke, 3)} / ${fmt(windRes.qzPsf, 2)} psf`, 'Seismic Snow Load', `${fmt(seisRes.seismicSnowPsf, 1)} psf`],
      ['Net P / ASD 0.6P', `${fmt(windRes.ultimatePressurePsf, 2)} / ${fmt(windRes.asdRawPsf, 2)} psf`, '1st Story Shear', `${fmt(seisRes.storyShearResisted['First Story'], 0)} lb`],
      ['Design Wind Pressure', `${fmt(windRes.designPressurePsf, 2)} psf (Zone ${state.wind.zone})`, '2nd / 3rd Story Shear', `${fmt(seisRes.storyShearResisted['Second Story'], 0)} / ${fmt(seisRes.storyShearResisted['Third Story'], 0)} lb`],
    ],
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`ALLOWABLE SHEAR WALL CAPACITIES (G = ${state.shearConfig.specificGravity}, SG Factor = ${caps.sgFactor.toFixed(2)})`, 14, y);
  y += 3;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 7.8, cellPadding: 1.8 },
    head: [['Code', 'Type', 'Description', 'Seismic ASD (plf)', 'Wind ASD (plf)']],
    body: caps.walls
      .filter((w) => w.side1Nominal > 0 || w.side2Nominal > 0)
      .map((w) => [
        w.code,
        w.blocked ? 'Blocked' : 'Unblocked',
        w.description,
        fmt(w.seismicAsdPlf, 1),
        fmt(w.windAsdPlf, 1),
      ]),
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  if (state.lrpItems.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('LATERAL RESTRAINT PANELS — APA PORTAL FRAME (LRP)', 14, y);
    y += 3;
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
      styles: { fontSize: 8, cellPadding: 2 },
      head: [['Location', 'Trib (H×W)', 'Fwind (lb)', 'Panel (in × ft)', 'Qty / Sides', 'Cap (lb)', 'Status']],
      body: state.lrpItems.map((it) => {
        const r = calcLrp(it, windRes.designPressurePsf);
        return [
          it.location,
          `${it.windHeightFt}×${it.windWidthFt} ft`,
          fmt(r.windForceLb, 0),
          `${it.panelWidthIn}" × ${it.panelHeightFt}'`,
          `${it.panelCount} (${it.bothSides ? '2 sides' : '1 side'})`,
          fmt(r.totalCapacityLb, 0),
          r.pass ? 'PASS' : 'FAIL',
        ];
      }),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DESIGN CRITERIA', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  designCriteria.forEach((c, i) => {
    doc.text(`• ${c}`, 14, y + 4 + i * 3.8);
  });

  const notesY = y + 6 + designCriteria.length * 3.8;
  const pageH = doc.internal.pageSize.getHeight();
  let ny = notesY;
  if (ny > pageH - 36) {
    doc.addPage();
    ny = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('ENGINEERING NOTES & DISCLAIMER', 14, ny);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  const engineeringNotes = [
    '• Wood Structural Panels (Structural I): Nominal shear values for SW0–SW5 assume Structural I WSP sheathing per AWC SDPWS. Verify or adjust capacity if using standard Rated Sheathing.',
    '• Anchor Bolts & Hold-Downs: All HDUE hold-downs assume Simpson Strong-Tie ESR-2330 / F-C-HDUE25 installation with ASTM F1554 Gr. 36 anchor bolts (min.), matching post sizes, and 0.229" × 3" × 3" plate washers in SDC D–F where required.',
    '• GWB Seismic Exclusion: In SDC D/D1, gypsum wallboard (GWB) on SW2–SW4 is automatically excluded from seismic shear wall capacity per IBC §2306.3 / SDPWS §4.3.3.3 (still included for wind).',
    '• Additional Checks Required: Confirm compression post/stud buckling, anchor bolt shear/spacing, perforated sill plate uplift, diaphragm/collector transfer, drift limits, and local code amendments.',
    '• Disclaimer: This report is a calculation aid only and does not replace independent engineering judgment. All inputs, detailing, and results must be reviewed and sealed by a licensed Professional Engineer (PE) or Designer of Record.',
  ];
  let curY = ny + 3.8;
  engineeringNotes.forEach((n) => {
    const lines = doc.splitTextToSize(n, 185);
    doc.text(lines, 14, curY);
    curY += lines.length * 3.3 + 0.6;
  });
  doc.setTextColor(15, 23, 42);

  // PAGE 2: Master Grid Plan & Summary Schedule
  if (state.gridLines.length > 0) {
    doc.addPage();
    drawHeader(doc, state, 'Master Grid Plan & Lateral Summary Schedule', 2, totalPages);

    const gridResults = state.gridLines.map((gl) => ({
      gl,
      r: calcGridLine(
        gl,
        windRes.designPressurePsf,
        seisRes,
        caps,
        state.seismic.sds,
        state.seismic.sdc,
        state.project.sdpwsEdition,
        state.project.asceEdition,
        state.project.buildingCode
      ),
    }));

    const statusByTag = new Map<string, boolean>();
    for (const { gl, r } of gridResults) {
      const m = gl.name.match(/\bGRID\s+([A-Z0-9]+)\b/i);
      const tag = m ? m[1].toUpperCase() : gl.name.trim().toUpperCase();
      const ok = r.windPass && r.seismicPass && (r.holdDown.notRequired || Boolean(r.holdDown.selectedModel));
      statusByTag.set(tag, (statusByTag.get(tag) ?? true) && ok);
    }

    const px = 22;
    const py = 26;
    const pw = 172;
    const ph = 82;
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(px, py, pw, ph, 2, 2, 'FD');

    const hSum = computeAxisTributaries(state.gridPlan.horizontalGrids);
    const vSum = computeAxisTributaries(state.gridPlan.verticalGrids);
    const bx = px + 22;
    const by = py + 16;
    const bw = pw - 42;
    const bh = ph - 30;
    const totX = Math.max(vSum.totalSpanFt, 1);
    const totY = Math.max(hSum.totalSpanFt, 1);

    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.35);
    doc.rect(bx, by, bw, bh);

    hSum.items.forEach((h) => {
      const gyLine = by + (h.positionFt / totY) * bh;
      const tag = h.label.trim().toUpperCase();
      const ok = statusByTag.get(tag);
      doc.setDrawColor(ok === undefined ? 148 : ok ? 21 : 180, ok === undefined ? 163 : ok ? 128 : 35, ok === undefined ? 184 : ok ? 61 : 24);
      doc.setLineWidth(ok === undefined ? 0.3 : 0.7);
      doc.line(bx - 5, gyLine, bx + bw + 4, gyLine);
      if (ok !== undefined) {
        doc.setFillColor(234, 88, 12);
        doc.circle(bx + 1.2, gyLine, 1.3, 'F');
        doc.circle(bx + bw - 1.2, gyLine, 1.3, 'F');
      }
      doc.setFillColor(ok === undefined ? 255 : ok ? 21 : 180, ok === undefined ? 255 : ok ? 128 : 35, ok === undefined ? 255 : ok ? 61 : 24);
      doc.circle(bx - 10, gyLine, 3.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(ok === undefined ? 51 : 255, ok === undefined ? 65 : 255, ok === undefined ? 85 : 255);
      doc.text(h.label, bx - 10, gyLine + 2.2, { align: 'center' });
    });

    vSum.items.forEach((v) => {
      const gxLine = bx + (v.positionFt / totX) * bw;
      const tag = v.label.trim().toUpperCase();
      const ok = statusByTag.get(tag);
      doc.setDrawColor(ok === undefined ? 148 : ok ? 21 : 180, ok === undefined ? 163 : ok ? 128 : 35, ok === undefined ? 184 : ok ? 61 : 24);
      doc.setLineWidth(ok === undefined ? 0.3 : 0.7);
      doc.line(gxLine, by - 5, gxLine, by + bh + 4);
      if (ok !== undefined) {
        doc.setFillColor(234, 88, 12);
        doc.circle(gxLine, by + 1.2, 1.3, 'F');
        doc.circle(gxLine, by + bh - 1.2, 1.3, 'F');
      }
      doc.setFillColor(ok === undefined ? 255 : ok ? 21 : 180, ok === undefined ? 255 : ok ? 128 : 35, ok === undefined ? 255 : ok ? 61 : 24);
      doc.circle(gxLine, by - 10, 3.6, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(ok === undefined ? 51 : 255, ok === undefined ? 65 : 255, ok === undefined ? 85 : 255);
      doc.text(v.label, gxLine, by - 7.8, { align: 'center' });
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Overall Plan: ${fmt(vSum.totalSpanFt, 1)}' × ${fmt(hSum.totalSpanFt, 1)}'   |   Green = PASS   |   Red = FAIL   |   Orange Dot = HDUE Hold-Down`,
      px + pw / 2,
      py + ph - 3.5,
      { align: 'center' }
    );
    doc.setTextColor(15, 23, 42);
    doc.setLineWidth(0.2);

    autoTable(doc, {
      startY: py + ph + 8,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
      styles: { fontSize: 7.4, cellPadding: 1.8 },
      head: [['Grid', 'Story', 'Method', 'Wind (D/C)', 'Seismic (D/C)', 'Tension (lb)', 'Gov. Tie', 'Sill Anchors']],
      body: gridResults.map(({ gl, r }) => [
        gl.name,
        gl.story,
        r.effectiveMethod === 'NONE' ? '—' : r.effectiveMethod,
        `${fmt(r.windDc, 2)} ${r.windPass ? 'PASS' : 'FAIL'}`,
        `${fmt(r.seismicDc, 2)} ${r.seismicPass ? 'PASS' : 'FAIL'}`,
        fmt(r.holdDown.tensionForceTLb, 0),
        r.holdDown.selectedModel ?? (r.holdDown.notRequired ? 'None req’d' : 'Exceeds'),
        `${r.holdDown.anchorBoltCount}× ${r.holdDown.anchorBoltSize} @ ${fmt(r.holdDown.anchorBoltSpacingFt, 1)}'`,
      ]),
    });
  }

  // FOLLOWING PAGES: 1 page per Grid Line
  state.gridLines.forEach((gl, idx) => {
    doc.addPage();
    const res = calcGridLine(
      gl,
      windRes.designPressurePsf,
      seisRes,
      caps,
      state.seismic.sds,
      state.seismic.sdc,
      state.project.sdpwsEdition,
      state.project.asceEdition,
      state.project.buildingCode
    );
    const methodTitle =
      res.effectiveMethod === 'MIXED'
        ? 'Combined (Perforated + Segmented) Shear Walls'
        : res.effectiveMethod === 'PERF'
          ? 'Perforated Shear Wall'
          : res.effectiveMethod === 'SEG'
            ? 'Segmented Shear Wall'
            : 'No Shear Walls';

    drawHeader(
      doc,
      state,
      `Grid Line: ${gl.name}  |  ${methodTitle} (${gl.story})`,
      idx + 3,
      totalPages
    );

    let gy = drawGridSchematics(doc, state, gl, res, 22);
    autoTable(doc, {
      startY: gy,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
      styles: { fontSize: 8.5, cellPadding: 2.3 },
      head: [['Demand / Check', 'Wind Analysis', 'Seismic Analysis']],
      body: [
        ['Tributary / Proportion', `${fmt(res.windAreaSqFt, 1)} ft² × ${fmt(res.windPressurePsf, 2)} psf`, `${(res.seismicProportion * 100).toFixed(1)}% × ${fmt(res.storySeismicShearLb, 0)} lb`],
        ['Design Shear Demand', `${fmt(res.windForceLb, 0)} lb`, `${fmt(res.seismicForceLb, 0)} lb`],
        ['Total Shear Capacity', `${fmt(res.windCapacityLb, 0)} lb`, `${fmt(res.seismicCapacityLb, 0)} lb`],
        ['D/C Ratio & Status', `${fmt(res.windDc, 2)} — ${res.windPass ? 'PASS' : 'FAIL'}`, `${fmt(res.seismicDc, 2)} — ${res.seismicPass ? 'PASS' : 'FAIL'}`],
      ],
    });
    gy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

    if (res.perfWalls.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('PERFORATED SHEAR WALL SCHEDULE', 14, gy);
      gy += 2.5;
      autoTable(doc, {
        startY: gy,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 7.3, cellPadding: 1.8 },
        head: [['Wall', 'SW', 'Lt', 'ΣFull', 'Min Seg', 'H', 'Open H', 'h/b', 'Co', 'AR Fac', 'Wind (lb)', 'Seis (lb)']],
        body: res.perfWalls.map((w, i) => [
          `P${i + 1}`,
          w.swCode,
          fmt(w.perfLengthFt, 1),
          fmt(w.fullHeightLengthFt, 1),
          fmt(w.shortestSegFt, 1),
          fmt(w.wallHeightFt, 1),
          fmt(w.openingHeightFt, 1),
          fmt(w.aspectRatio, 2),
          fmt(w.coFactor, 2),
          fmt(w.aspectFactor, 2),
          fmt(w.windCapLb, 0),
          fmt(w.seismicCapLb, 0),
        ]),
        foot:
          res.effectiveMethod === 'MIXED'
            ? [['', 'Perf Subtotal', '', '', '', '', '', '', '', '', fmt(res.perfWindCapacityLb, 0), fmt(res.perfSeismicCapacityLb, 0)]]
            : undefined,
      });
      gy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
    }

    if (res.segWalls.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('SEGMENTED SHEAR WALL SCHEDULE', 14, gy);
      gy += 2.5;
      autoTable(doc, {
        startY: gy,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 7.6, cellPadding: 1.9 },
        head: [['Wall', 'SW', 'Length (ft)', 'Height (ft)', 'h/b', 'AR Fac', 'Wind (plf)', 'Wind (lb)', 'Seis (plf)', 'Seis (lb)']],
        body: res.segWalls.map((w, i) => [
          `S${i + 1}`,
          w.swCode,
          fmt(w.lengthFt, 1),
          fmt(w.heightFt, 1),
          fmt(w.aspectRatio, 2),
          fmt(w.aspectFactor, 2),
          fmt(w.designWindPlf, 1),
          fmt(w.windCapLb, 0),
          fmt(w.designSeismicPlf, 1),
          fmt(w.seismicCapLb, 0),
        ]),
        foot:
          res.effectiveMethod === 'MIXED'
            ? [['', 'Seg Subtotal', '', '', '', '', '', fmt(res.segWindCapacityLb, 0), '', fmt(res.segSeismicCapacityLb, 0)]]
            : undefined,
      });
      gy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
    }

    if (res.perfWalls.length === 0 && res.segWalls.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.text('No perforated or segmented shear walls assigned to this grid line.', 14, gy);
      gy += 7;
    }

    const govLabel = res.holdDown.governingLabel ? ` — Gov. ${res.holdDown.governingLabel}` : '';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      `OVERTURNING & ${gl.tieType.toUpperCase()} CHECK${govLabel} (${res.holdDown.deadLoadFactor.toFixed(2)}D)`,
      14,
      gy
    );
    gy += 2.5;
    autoTable(doc, {
      startY: gy,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42] },
      styles: { fontSize: 8.2, cellPadding: 2.1 },
      body: [
        [
          res.wallHoldDowns.length > 1 ? 'Gov. Wall Share V (of Grid V)' : 'Shear Force, V',
          res.wallHoldDowns.length > 1
            ? `${fmt(res.holdDown.shearForceVLb, 0)} lb (of ${fmt(res.holdDown.totalGridShearLb, 0)} lb)`
            : `${fmt(res.holdDown.shearForceVLb, 0)} lb`,
          'Wall Height, h',
          `${fmt(res.holdDown.wallHeightFt, 1)} ft`,
        ],
        [
          'Permanent DL (plf / W)',
          `${fmt(res.holdDown.deadLoadPlf, 0)} plf / ${fmt(res.holdDown.deadLoadWLb, 0)} lb`,
          'ASD Wind Uplift / T_above',
          `${fmt(res.holdDown.windUpliftLb, 0)} lb / ${fmt(res.holdDown.tensionAboveLb, 0)} lb`,
        ],
        ['Ref Length, L / ΣFull', `${fmt(res.holdDown.wallLengthRefFt, 1)} / ${fmt(res.holdDown.sumFullHeightFt, 1)} ft${res.holdDown.holdDownOffsetIn > 0 ? ` (arm ${fmt(res.holdDown.effectiveArmFt, 2)}′)` : ''}`, 'Governing Tension T', `${fmt(res.holdDown.tensionForceTLb, 0)} lb`],
        [
          'Boundary Post / Stud Pack',
          (() => {
            const p = calcBoundaryPost(res.holdDown.compressionForceCLb, res.holdDown.wallHeightFt || 9, caps.sgFactor >= 1.0, res.holdDown.selectedModel);
            return `${fmt(res.holdDown.compressionForceCLb, 0)} lb → ${p.label}`;
          })(),
          'Sill Anchor Bolts',
          `${res.holdDown.anchorBoltCount}× ${res.holdDown.anchorBoltSize} @ ${fmt(res.holdDown.anchorBoltSpacingFt, 1)}′ O.C. (max ${res.holdDown.anchorBoltMaxFt}′)`,
        ],
        [
          'Foundation / HDUE Embed',
          (() => {
            const f = getFoundationCheck(res.holdDown.selectedModel);
            return f ? `${f.embedIn}" embed · ${f.edgeDistIn}" edge · min ${f.minFootingWidthIn}" footing` : 'No HDUE req’d';
          })(),
          'Est. Governing Drift',
          `${fmt(res.holdDown.estDriftIn, 2)}" (${(res.holdDown.driftRatio * 100).toFixed(2)}%) — ${res.holdDown.driftPass ? 'OK' : 'EXCEEDS 2%'}`,
        ],
        ['Overturning Mo = h·V', `${fmt(res.holdDown.overturningMomentMo, 0)} lb-ft`, 'Required Mr = Mo − Md', `${fmt(res.holdDown.requiredMomentMr, 0)} lb-ft`],
        ['Equation Basis', { content: res.holdDown.equationRef, colSpan: 3 }],
        ['Recommendation', { content: res.holdDown.callout, colSpan: 3 }],
      ],
    });
    gy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

    if (res.wallHoldDowns.length > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('PER-WALL OVERTURNING & HOLD-DOWN / STRAP SCHEDULE', 14, gy);
      gy += 2.5;
      autoTable(doc, {
        startY: gy,
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42] },
        styles: { fontSize: 6.7, cellPadding: 1.5 },
        head: [['Wall', 'Type', 'SW', 'V (lb)', 'h', 'ΣFull/L', 'Co', 'DL (plf)', 'Uplift', 'T_above', 'DL W', 'Tension T', 'Tie Model', 'Cap']],
        body: res.wallHoldDowns.map((wh) => [
          wh.label,
          wh.wallType,
          wh.swCode,
          fmt(wh.shearShareLb, 0),
          fmt(wh.wallHeightFt, 1),
          fmt(wh.effectiveFullHeightFt, 1),
          wh.coFactor !== null ? fmt(wh.coFactor, 2) : '—',
          fmt(wh.deadLoadPlf, 0),
          fmt(wh.windUpliftPlf, 0),
          fmt(wh.tensionAboveLb, 0),
          fmt(wh.deadLoadWLb, 0),
          fmt(wh.tensionForceTLb, 0),
          wh.selectedModel ?? (wh.notRequired ? 'None req’d' : 'Exceeds'),
          wh.selectedCapacityLb !== null ? fmt(wh.selectedCapacityLb, 0) : '—',
        ]),
      });
      gy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    }

    if (res.codeWarnings.length > 0) {
      const pageH = doc.internal.pageSize.getHeight();
      if (gy > pageH - 28) {
        doc.addPage();
        gy = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(146, 64, 14);
      doc.text(`${state.project.sdpwsEdition.replace('_', ' ')} / ${state.project.buildingCode.replace('_', ' ')} §2306.3 CODE CHECKS & DETAILING NOTES`, 14, gy);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      let cy = gy + 4;
      res.codeWarnings.forEach((w) => {
        const lines = doc.splitTextToSize(`• ${w}`, 185);
        doc.text(lines, 14, cy);
        cy += lines.length * 3.8;
      });
      doc.setTextColor(15, 23, 42);
    }
  });

  const slug = safeSlug(state.project.projectNumber || state.project.name);
  doc.save(`${slug}-lateral-calcs.pdf`);
}

export function downloadSummaryCsv(state: LateralProjectState): void {
  const windRes = calcWindPressure(state.wind, state.project.asceEdition);
  const seisRes = calcSeismicLoads(state.seismic, state.project.asceEdition);
  const caps = calcShearCapacities(state.shearConfig);
  const rows: string[][] = [
    ['Grid Line', 'Method', 'Story', 'Fwind (lb)', 'Wind Cap (lb)', 'Wind Check', 'Fseismic (lb)', 'Seismic Cap (lb)', 'Seismic Check', 'Gov. Tension T (lb)', 'Gov. Wall', 'Hold-Down / Strap'],
  ];
  for (const gl of state.gridLines) {
    const r = calcGridLine(
      gl,
      windRes.designPressurePsf,
      seisRes,
      caps,
      state.seismic.sds,
      state.seismic.sdc,
      state.project.sdpwsEdition,
      state.project.asceEdition,
      state.project.buildingCode
    );
    rows.push([
      gl.name,
      r.effectiveMethod,
      gl.story,
      String(Math.round(r.windForceLb)),
      String(Math.round(r.windCapacityLb)),
      r.windPass ? 'PASS' : 'FAIL',
      String(Math.round(r.seismicForceLb)),
      String(Math.round(r.seismicCapacityLb)),
      r.seismicPass ? 'PASS' : 'FAIL',
      String(Math.round(r.holdDown.tensionForceTLb)),
      r.holdDown.governingLabel ?? '—',
      r.holdDown.callout,
    ]);
  }
  const csv = rows
    .map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeSlug(state.project.projectNumber || state.project.name)}-lateral-summary.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Generates a sheet-ready Structural Schedules PDF containing:
 * 1) Shear Wall Schedule (SW0-SW7)
 * 2) Hold-Down (HDUE), Boundary Post & Sill Anchor Bolt Schedule
 */
export function downloadSchedulesPdf(state: LateralProjectState): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const windRes = calcWindPressure(state.wind, state.project.asceEdition);
  const seisRes = calcSeismicLoads(state.seismic, state.project.asceEdition);
  const caps = calcShearCapacities(state.shearConfig);

  drawHeader(doc, state, 'Structural Schedules — Shear Walls, HDUE Hold-Downs & Anchor Bolts', 1, 1);

  let y = 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`1. SHEAR WALL SCHEDULE (Framing SG = ${state.shearConfig.specificGravity}, Factor = ${caps.sgFactor.toFixed(2)})`, 14, y);
  y += 2.5;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 7.4, cellPadding: 1.8 },
    head: [['Code', 'Blocked', 'Sheathing & Nailing Description', 'Seis ASD (plf)', 'Wind ASD (plf)']],
    body: caps.walls
      .filter((w) => w.side1Nominal > 0 || w.side2Nominal > 0)
      .map((w) => [
        w.code,
        w.blocked ? 'Yes' : 'No',
        w.description,
        fmt(w.seismicAsdPlf, 0),
        fmt(w.windAsdPlf, 0),
      ]),
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('2. GRID LINE HOLD-DOWN (HDUE), BOUNDARY POST & ANCHOR BOLT SCHEDULE', 14, y);
  y += 2.5;

  const gridRows = state.gridLines.map((gl) => {
    const r = calcGridLine(
      gl,
      windRes.designPressurePsf,
      seisRes,
      caps,
      state.seismic.sds,
      state.seismic.sdc,
      state.project.sdpwsEdition,
      state.project.asceEdition,
      state.project.buildingCode
    );
    const post = calcBoundaryPost(
      r.holdDown.compressionForceCLb,
      r.holdDown.wallHeightFt || 9,
      caps.sgFactor >= 1.0,
      r.holdDown.selectedModel
    );
    const fnd = getFoundationCheck(r.holdDown.selectedModel);
    const isInt =
      Boolean(gl.isInterior) ||
      gl.perfWalls.some((w) => w.isInterior) ||
      gl.segWalls.some((w) => w.isInterior);
    const maxOff = Math.max(
      0,
      ...gl.perfWalls.map((w) => w.offsetFromGridFt ?? 0),
      ...gl.segWalls.map((w) => w.offsetFromGridFt ?? 0)
    );
    const tags = [isInt ? 'INT' : '', maxOff > 0.75 ? `OFF ${maxOff.toFixed(1)}'` : ''].filter(Boolean);
    const swCodes = Array.from(
      new Set([...r.perfWalls.map((w) => w.swCode), ...r.segWalls.map((w) => w.swCode)])
    ).join('/') || '—';
    return [
      tags.length ? `${gl.name}\n[${tags.join(', ')}]` : gl.name,
      gl.story.replace(' Story', ''),
      swCodes,
      r.holdDown.selectedModel ?? (r.holdDown.notRequired ? 'None' : 'EXCEEDS'),
      fmt(r.holdDown.tensionForceTLb, 0),
      post.label,
      fnd ? `${fnd.embedIn}" / ${fnd.minFootingWidthIn}"` : '—',
      `${r.holdDown.anchorBoltCount}× ${r.holdDown.anchorBoltSize} @ ${fmt(r.holdDown.anchorBoltSpacingFt, 1)}'`,
      r.windPass && r.seismicPass ? 'PASS' : 'FAIL',
    ];
  });

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 6.9, cellPadding: 1.6 },
    head: [['Grid', 'Story', 'SW', 'HDUE Tie', 'T (lb)', 'Boundary Post', 'Embed/Ftg', 'Sill Anchors', 'Status']],
    body: gridRows.length > 0 ? gridRows : [['—', '—', '—', '—', '—', '—', '—', '—', '—']],
  });

  const slug = safeSlug(state.project.projectNumber || state.project.name);
  doc.save(`${slug}-schedules.pdf`);
}
