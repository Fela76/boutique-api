import PDFDocument from 'pdfkit';
import { pdfAmount } from '../../products/labels/labels-pdf';
import type {
  Cell,
  CellKind,
  ReportDocument,
  ReportSection,
} from './report-document';

const MARGIN = 40;
const ROW = 18;
const WIDTH = 595 - MARGIN * 2;

const dateTime = (date: Date): string =>
  new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Conakry',
  }).format(date);

/** Une cellule en texte : montants en « 12 000 GNF », nombres avec séparateur de milliers. */
export function formatCell(value: Cell, kind: CellKind): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (kind === 'money') return pdfAmount(value);
  return new Intl.NumberFormat('fr-FR')
    .format(value)
    .replace(/[\u202f\u00a0]/g, String.fromCharCode(0xa0));
}

function ensureRoom(doc: PDFKit.PDFDocument, needed: number): void {
  if (doc.y + needed > doc.page.height - MARGIN) {
    doc.addPage();
  }
}

function drawHeader(doc: PDFKit.PDFDocument, report: ReportDocument): void {
  doc.font('Helvetica-Bold').fontSize(18).text(report.shop, MARGIN, MARGIN);
  doc.font('Helvetica-Bold').fontSize(13).text(report.title);
  doc.font('Helvetica').fontSize(10);
  if (report.period !== null) doc.text(report.period);
  doc.text(`Exporté le ${dateTime(report.generatedAt)}`);
  doc.moveDown(0.8);
  for (const figure of report.figures) {
    ensureRoom(doc, ROW);
    const y = doc.y;
    doc
      .font('Helvetica')
      .fontSize(10)
      .text(figure.label, MARGIN, y, { width: WIDTH * 0.6 });
    doc
      .font('Helvetica-Bold')
      .text(formatCell(figure.value, figure.kind), MARGIN + WIDTH * 0.6, y, {
        width: WIDTH * 0.4,
        align: 'right',
      });
    doc.moveDown(0.3);
  }
}

function drawRow(
  doc: PDFKit.PDFDocument,
  section: ReportSection,
  widths: number[],
  cells: Cell[],
  bold: boolean,
): void {
  ensureRoom(doc, ROW);
  const y = doc.y;
  let x = MARGIN;
  section.columns.forEach((column, i) => {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9)
      .text(formatCell(cells[i] ?? null, column.kind), x, y, {
        width: (widths[i] ?? 0) - 6,
        align: i === 0 ? 'left' : 'right',
        lineBreak: false,
        ellipsis: true,
      });
    x += widths[i] ?? 0;
  });
  doc.y = y + ROW;
}

function drawSection(doc: PDFKit.PDFDocument, section: ReportSection): void {
  ensureRoom(doc, ROW * 3);
  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(12).text(section.title, MARGIN, doc.y);
  doc.moveDown(0.3);
  if (section.rows.length === 0) {
    doc.font('Helvetica').fontSize(10).fillColor('#666666').text(section.empty);
    doc.fillColor('#000000');
    return;
  }
  // La première colonne (le libellé) prend 40 % de la largeur, les autres se partagent le reste.
  const count = section.columns.length;
  const rest = count > 1 ? 0.6 / (count - 1) : 0;
  const widths = section.columns.map(
    (_, i) => WIDTH * (i === 0 ? (count > 1 ? 0.4 : 1) : rest),
  );
  drawRow(
    doc,
    section,
    widths,
    section.columns.map((c) => c.header),
    true,
  );
  doc
    .moveTo(MARGIN, doc.y - 4)
    .lineTo(MARGIN + WIDTH, doc.y - 4)
    .lineWidth(0.5)
    .strokeColor('#888888')
    .stroke();
  for (const row of section.rows) drawRow(doc, section, widths, row, false);
  if (section.total !== undefined)
    drawRow(doc, section, widths, section.total, true);
}

/** Le rapport en PDF A4 : en-tête de la boutique, période, date d'export, chiffres clés, tableaux. */
export async function buildReportPdf(report: ReportDocument): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    info: { Title: `${report.title} — ${report.shop}` },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    doc.on('end', () => resolve());
    doc.on('error', reject);
  });
  drawHeader(doc, report);
  for (const section of report.sections) drawSection(doc, section);
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}
