import { pdfAmount } from '../products/labels/labels-pdf';
import {
  COLORS,
  dateTime,
  drawBand,
  newDocument,
  pageBox,
  type PageBox,
} from '../reports/export/pdf-style';
import type {
  SaleListRow,
  SalesTotals,
} from './repositories/sales-admin-repository.interface';

export interface SalesExportContent {
  shop: string;
  generatedAt: Date;
  rows: readonly SaleListRow[];
  totals: SalesTotals;
  /** Ce qui limite la liste (période, filtres) : une ligne lisible en tête du document. */
  description: string;
}

const MARGIN = 30;
const ROW = 20;
const BOTTOM = MARGIN + 16;
// Paysage A4 : 842 × 595 points ; les largeurs suivent la place disponible (782).
const COLUMNS = [
  { title: 'N°', share: 0.13, align: 'left' },
  { title: 'Date', share: 0.14, align: 'left' },
  { title: 'Vendeur', share: 0.14, align: 'left' },
  { title: 'Client', share: 0.2, align: 'left' },
  { title: 'Total', share: 0.13, align: 'right' },
  { title: 'Encaissé', share: 0.13, align: 'right' },
  { title: 'À crédit', share: 0.13, align: 'right' },
] as const;

function figures(totals: SalesTotals): { label: string; value: string }[] {
  return [
    { label: 'Ventes validées', value: String(totals.nombre) },
    { label: 'Total', value: pdfAmount(Number(totals.total)) },
    { label: 'Encaissé', value: pdfAmount(Number(totals.encaisse)) },
    { label: 'Vendu à crédit', value: pdfAmount(Number(totals.credit)) },
    { label: 'Remises', value: pdfAmount(Number(totals.remises)) },
  ];
}

function drawCards(
  doc: PDFKit.PDFDocument,
  box: PageBox,
  totals: SalesTotals,
): void {
  const gap = 8;
  const items = figures(totals);
  const cardWidth = (box.width - gap * (items.length - 1)) / items.length;
  const top = doc.y;
  items.forEach((item, index) => {
    const x = MARGIN + index * (cardWidth + gap);
    doc.roundedRect(x, top, cardWidth, 42, 6).fill(COLORS.card);
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(8.5)
      .text(item.label, x + 10, top + 8, {
        width: cardWidth - 20,
        lineBreak: false,
      });
    doc
      .fillColor(COLORS.text)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(item.value, x + 10, top + 21, {
        width: cardWidth - 20,
        lineBreak: false,
        ellipsis: true,
      });
  });
  doc.y = top + 42 + 14;
  doc.x = MARGIN;
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  box: PageBox,
  widths: number[],
): void {
  const y = doc.y;
  doc.rect(MARGIN, y, box.width, ROW).fill(COLORS.band);
  let x = MARGIN;
  COLUMNS.forEach((column, index) => {
    doc
      .fillColor(COLORS.brand)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(column.title, x + 6, y + 6, {
        width: (widths[index] ?? 0) - 12,
        align: column.align,
        lineBreak: false,
      });
    x += widths[index] ?? 0;
  });
  doc.y = y + ROW;
}

function drawSale(
  doc: PDFKit.PDFDocument,
  box: PageBox,
  widths: number[],
  row: SaleListRow,
  zebra: boolean,
): void {
  const y = doc.y;
  const cancelled = row.statut === 'ANNULEE';
  const credit = Number(row.resteDu) > 0;
  if (zebra) doc.rect(MARGIN, y, box.width, ROW).fill(COLORS.zebra);
  const cells = [
    cancelled ? `${row.numero} (annulée)` : row.numero,
    dateTime(row.occurredAt),
    row.vendeur,
    row.client ?? '—',
    pdfAmount(Number(row.total)),
    pdfAmount(Number(row.montantRegle)),
    credit ? pdfAmount(Number(row.resteDu)) : '—',
  ];
  let x = MARGIN;
  COLUMNS.forEach((column, i) => {
    const color = cancelled
      ? COLORS.muted
      : i === 6 && credit
        ? COLORS.danger
        : COLORS.text;
    doc
      .fillColor(color)
      .font('Helvetica')
      .fontSize(9)
      .text(cells[i] ?? '', x + 6, y + 6, {
        width: (widths[i] ?? 0) - 12,
        height: 11,
        align: column.align,
        lineBreak: false,
        ellipsis: true,
      });
    x += widths[i] ?? 0;
  });
  doc.y = y + ROW;
}

/** L'historique des ventes en PDF A4 paysage : bandeau, chiffres clés, tableau (HIS-03). */
export async function buildSalesPdf(
  content: SalesExportContent,
): Promise<Buffer> {
  const { doc, done } = newDocument({
    size: 'A4',
    layout: 'landscape',
    margin: MARGIN,
    title: `Ventes — ${content.shop}`,
  });
  const box = pageBox(doc, MARGIN);
  const widths = COLUMNS.map((column) => box.width * column.share);
  drawBand(doc, box, {
    shop: content.shop,
    title: 'Historique des ventes',
    lines: [content.description, `Exporté le ${dateTime(content.generatedAt)}`],
  });
  drawCards(doc, box, content.totals);
  if (content.rows.length === 0) {
    doc
      .fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(10)
      .text('Aucune vente ne correspond à ces filtres.', MARGIN + 4, doc.y);
    return done();
  }
  drawHeader(doc, box, widths);
  content.rows.forEach((row, index) => {
    if (doc.y + ROW > doc.page.height - BOTTOM) {
      doc.addPage();
      doc.y = MARGIN;
      drawHeader(doc, box, widths);
    }
    drawSale(doc, box, widths, row, index % 2 === 1);
  });
  return done();
}
