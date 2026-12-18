import { pdfAmount } from '../../products/labels/labels-pdf';
import type {
  Cell,
  CellKind,
  ReportDocument,
  ReportSection,
} from './report-document';
import {
  COLORS,
  dateTime,
  drawBand,
  newDocument,
  pageBox,
  type PageBox,
} from './pdf-style';

const MARGIN = 36;
const ROW = 20;
const BOTTOM = MARGIN + 16;

/** Une cellule en texte : montants en « 12 000 GNF », nombres avec séparateur de milliers. */
export function formatCell(value: Cell, kind: CellKind): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (kind === 'money') return pdfAmount(value);
  return new Intl.NumberFormat('fr-FR')
    .format(value)
    .replace(/[\u202f\u00a0]/g, String.fromCharCode(0xa0));
}

function ensureRoom(doc: PDFKit.PDFDocument, needed: number): boolean {
  if (doc.y + needed > doc.page.height - BOTTOM) {
    doc.addPage();
    doc.y = MARGIN;
    doc.x = MARGIN;
    return true;
  }
  return false;
}

/** Les chiffres clés, en cartes de deux par ligne. */
function drawFigures(
  doc: PDFKit.PDFDocument,
  box: PageBox,
  report: ReportDocument,
): void {
  const gap = 10;
  const cardWidth = (box.width - gap) / 2;
  const cardHeight = 44;
  report.figures.forEach((figure, index) => {
    const column = index % 2;
    if (column === 0) ensureRoom(doc, cardHeight + gap);
    const x = box.margin + column * (cardWidth + gap);
    const y = doc.y;
    doc.roundedRect(x, y, cardWidth, cardHeight, 6).fill(COLORS.card);
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(8.5)
      .text(figure.label, x + 10, y + 8, {
        width: cardWidth - 20,
        lineBreak: false,
        ellipsis: true,
      });
    doc
      .fillColor(COLORS.text)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(formatCell(figure.value, figure.kind), x + 10, y + 21, {
        width: cardWidth - 20,
        lineBreak: false,
        ellipsis: true,
      });
    if (column === 1 || index === report.figures.length - 1) {
      doc.y = y + cardHeight + gap;
    } else {
      doc.y = y;
    }
  });
  doc.x = box.margin;
}

/** La première colonne (le libellé) prend 40 % de la largeur, les autres se partagent le reste. */
function columnWidths(section: ReportSection, box: PageBox): number[] {
  const count = section.columns.length;
  const first = count <= 3 ? 0.5 : 0.4;
  const rest = count > 1 ? (1 - first) / (count - 1) : 0;
  return section.columns.map(
    (_, i) => box.width * (i === 0 ? (count > 1 ? first : 1) : rest),
  );
}

function drawRow(
  doc: PDFKit.PDFDocument,
  section: ReportSection,
  widths: number[],
  cells: Cell[],
  style: 'header' | 'body' | 'total',
  zebra: boolean,
): void {
  const y = doc.y;
  const width = widths.reduce((sum, w) => sum + w, 0);
  if (style === 'header') {
    doc.rect(MARGIN, y, width, ROW).fill(COLORS.band);
  } else if (zebra) {
    doc.rect(MARGIN, y, width, ROW).fill(COLORS.zebra);
  }
  if (style === 'total') {
    doc
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + width, y)
      .lineWidth(1)
      .strokeColor(COLORS.brand)
      .stroke();
  }
  let x = MARGIN;
  section.columns.forEach((column, i) => {
    doc
      .fillColor(style === 'header' ? COLORS.brand : COLORS.text)
      .font(style === 'body' ? 'Helvetica' : 'Helvetica-Bold')
      .fontSize(9)
      .text(formatCell(cells[i] ?? null, column.kind), x + 6, y + 6, {
        width: (widths[i] ?? 0) - 12,
        height: 11,
        align: i === 0 ? 'left' : 'right',
        lineBreak: false,
        ellipsis: true,
      });
    x += widths[i] ?? 0;
  });
  doc.y = y + ROW;
  doc.x = MARGIN;
}

function drawSection(
  doc: PDFKit.PDFDocument,
  box: PageBox,
  section: ReportSection,
): void {
  ensureRoom(doc, ROW * 4 + 24);
  doc.y += 10;
  const titleY = doc.y;
  doc.rect(MARGIN, titleY + 1, 4, 14).fill(COLORS.accent);
  doc
    .fillColor(COLORS.text)
    .font('Helvetica-Bold')
    .fontSize(12)
    .text(section.title, MARGIN + 12, titleY, { lineBreak: false });
  doc.y = titleY + 24;
  doc.x = MARGIN;
  if (section.rows.length === 0) {
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text(section.empty, MARGIN + 4, doc.y);
    doc.fillColor(COLORS.text);
    doc.y += 10;
    return;
  }
  const widths = columnWidths(section, box);
  const headers = section.columns.map((c) => c.header);
  drawRow(doc, section, widths, headers, 'header', false);
  section.rows.forEach((row, index) => {
    // Un tableau qui continue sur la page suivante y reprend son en-tête.
    if (ensureRoom(doc, ROW * 2)) {
      drawRow(doc, section, widths, headers, 'header', false);
    }
    drawRow(doc, section, widths, row, 'body', index % 2 === 1);
  });
  if (section.total !== undefined) {
    ensureRoom(doc, ROW);
    drawRow(doc, section, widths, section.total, 'total', false);
  }
  doc.y += 6;
}

/** Le rapport en PDF A4 : bandeau de la boutique, chiffres clés en cartes, tableaux lisibles. */
export async function buildReportPdf(report: ReportDocument): Promise<Buffer> {
  const { doc, done } = newDocument({
    size: 'A4',
    margin: MARGIN,
    title: `${report.title} — ${report.shop}`,
  });
  const box = pageBox(doc, MARGIN);
  drawBand(doc, box, {
    shop: report.shop,
    title: report.title,
    lines: [
      ...(report.period !== null ? [report.period] : []),
      `Exporté le ${dateTime(report.generatedAt)}`,
    ],
  });
  drawFigures(doc, box, report);
  for (const section of report.sections) drawSection(doc, box, section);
  return done();
}
