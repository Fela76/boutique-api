import PDFDocument from 'pdfkit';
import { pdfAmount } from '../products/labels/labels-pdf';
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
const ROW_HEIGHT = 18;
// Paysage A4 : 842 × 595 points. Largeurs des colonnes (somme ≈ 780).
const COLUMNS = [
  { title: 'N°', width: 90, align: 'left' },
  { title: 'Date', width: 105, align: 'left' },
  { title: 'Vendeur', width: 100, align: 'left' },
  { title: 'Client', width: 150, align: 'left' },
  { title: 'Total', width: 105, align: 'right' },
  { title: 'Encaissé', width: 105, align: 'right' },
  { title: 'Reste dû', width: 95, align: 'right' },
] as const;

const dateTime = (date: Date): string =>
  new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Conakry',
  }).format(date);

function drawHeaderRow(doc: PDFKit.PDFDocument, y: number): void {
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#000000');
  let x = MARGIN;
  for (const column of COLUMNS) {
    doc.text(column.title, x, y, {
      width: column.width - 6,
      align: column.align,
    });
    x += column.width;
  }
  doc
    .moveTo(MARGIN, y + ROW_HEIGHT - 4)
    .lineTo(MARGIN + 750, y + ROW_HEIGHT - 4)
    .lineWidth(0.5)
    .strokeColor('#888888')
    .stroke();
}

function drawRow(doc: PDFKit.PDFDocument, row: SaleListRow, y: number): void {
  const cancelled = row.statut === 'ANNULEE';
  const cells = [
    cancelled ? `${row.numero} (annulée)` : row.numero,
    dateTime(row.occurredAt),
    row.vendeur,
    row.client ?? '—',
    pdfAmount(Number(row.total)),
    pdfAmount(Number(row.montantRegle)),
    pdfAmount(Number(row.resteDu)),
  ];
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(cancelled ? '#888888' : '#000000');
  let x = MARGIN;
  COLUMNS.forEach((column, index) => {
    doc.text(cells[index] ?? '', x, y, {
      width: column.width - 6,
      align: column.align,
      lineBreak: false,
      ellipsis: true,
    });
    x += column.width;
  });
}

/** L'historique des ventes en PDF A4 paysage : en-tête de la boutique, filtres, tableau, totaux (HIS-03). */
export async function buildSalesPdf(
  content: SalesExportContent,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: MARGIN,
    info: { Title: `Ventes — ${content.shop}` },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    doc.on('end', () => resolve());
    doc.on('error', reject);
  });

  doc.font('Helvetica-Bold').fontSize(16).text(content.shop, MARGIN, MARGIN);
  doc
    .font('Helvetica')
    .fontSize(10)
    .text(`Historique des ventes — exporté le ${dateTime(content.generatedAt)}`)
    .text(content.description);
  const { totals } = content;
  doc
    .moveDown(0.5)
    .font('Helvetica-Bold')
    .text(
      `${totals.nombre} vente(s) validée(s) · total ${pdfAmount(Number(totals.total))} · encaissé ${pdfAmount(Number(totals.encaisse))} · à crédit ${pdfAmount(Number(totals.credit))} · remises ${pdfAmount(Number(totals.remises))}`,
    );

  let y = doc.y + 12;
  drawHeaderRow(doc, y);
  y += ROW_HEIGHT;
  for (const row of content.rows) {
    if (y > doc.page.height - MARGIN - ROW_HEIGHT) {
      doc.addPage();
      y = MARGIN;
      drawHeaderRow(doc, y);
      y += ROW_HEIGHT;
    }
    drawRow(doc, row, y);
    y += ROW_HEIGHT;
  }
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}
