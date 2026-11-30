import PDFDocument from 'pdfkit';
import { labelBoxes, type LabelBox } from './label-layout';

export interface LabelContent {
  /** Nom du produit (et du conditionnement, le cas échéant). */
  title: string;
  /** Prix de vente, en GNF. */
  price: number;
  /** PNG du code-barres, déjà dessiné. */
  barcode: Buffer;
}

const PADDING = 8;
const TITLE_HEIGHT = 24;

/**
 * 12000 → « 12 000 GNF ». Un espace insécable simple (U+00A0) : les polices de
 * base d'un PDF ne connaissent pas l'espace fine de `Intl` (U+202F).
 */
export const NBSP = String.fromCharCode(0xa0);

export function pdfAmount(amount: number): string {
  const grouped = String(Math.round(amount)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    NBSP,
  );
  return `${grouped}${NBSP}GNF`;
}

function drawLabel(
  doc: PDFKit.PDFDocument,
  image: string,
  content: LabelContent,
  box: LabelBox,
): void {
  const inner = box.width - PADDING * 2;
  // Trait fin : repère de découpe.
  doc
    .lineWidth(0.4)
    .strokeColor('#bbbbbb')
    .rect(box.x + 1, box.y + 1, box.width - 2, box.height - 2)
    .stroke();
  doc
    .fillColor('#000000')
    .font('Helvetica-Bold')
    .fontSize(9)
    .text(content.title, box.x + PADDING, box.y + PADDING, {
      width: inner,
      height: TITLE_HEIGHT,
      ellipsis: true,
    });
  doc
    .fontSize(15)
    .text(
      pdfAmount(content.price),
      box.x + PADDING,
      box.y + PADDING + TITLE_HEIGHT + 2,
      { width: inner, lineBreak: false },
    );
  const top = box.y + PADDING + TITLE_HEIGHT + 24;
  doc.image(image, box.x + PADDING, top, {
    fit: [inner, box.y + box.height - PADDING / 2 - top],
    align: 'center',
  });
}

/** Le PDF A4 de `copies` étiquettes identiques, 24 par page. */
export async function buildLabelsPdf(
  content: LabelContent,
  copies: number,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    info: { Title: `Étiquettes — ${content.title}` },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    doc.on('end', () => resolve());
    doc.on('error', reject);
  });

  // Une image donnée en texte (data URI) : PDFKit la garde en mémoire et n'en écrit qu'une
  // seule copie dans le fichier, réutilisée par chaque étiquette.
  const image = `data:image/png;base64,${content.barcode.toString('base64')}`;
  let page = -1;
  for (const box of labelBoxes(copies)) {
    if (box.page !== page) {
      doc.addPage();
      page = box.page;
    }
    drawLabel(doc, image, content, box);
  }
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}
