import PDFDocument from 'pdfkit';

/** Couleurs et gestes communs à tous les PDF (rapports, historique des ventes). */
export const COLORS = {
  brand: '#262B55',
  accent: '#F4C430',
  text: '#1B1D2B',
  muted: '#6B6E80',
  line: '#D9D7E3',
  card: '#F5F3EE',
  band: '#ECEAF5',
  zebra: '#FAF9F7',
  danger: '#B42318',
} as const;

export interface PageBox {
  margin: number;
  width: number;
}

export function pageBox(doc: PDFKit.PDFDocument, margin: number): PageBox {
  return { margin, width: doc.page.width - margin * 2 };
}

export const dateTime = (date: Date): string =>
  new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Conakry',
  }).format(date);

export function newDocument(options: {
  size: 'A4';
  layout?: 'portrait' | 'landscape';
  margin: number;
  title: string;
}): {
  doc: PDFKit.PDFDocument;
  done: () => Promise<Buffer>;
} {
  const { title, ...rest } = options;
  const doc = new PDFDocument({
    ...rest,
    bufferPages: true,
    info: { Title: title },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const finished = new Promise<void>((resolve, reject) => {
    doc.on('end', () => resolve());
    doc.on('error', reject);
  });
  return {
    doc,
    done: async () => {
      addFooters(doc, options.margin);
      doc.end();
      await finished;
      return Buffer.concat(chunks);
    },
  };
}

/** Bandeau du haut : la boutique, le titre du document, la période et la date d'export. */
export function drawBand(
  doc: PDFKit.PDFDocument,
  box: PageBox,
  band: {
    shop: string;
    title: string;
    lines: string[];
  },
): void {
  const height = 64;
  doc.rect(0, 0, doc.page.width, height).fill(COLORS.brand);
  doc.rect(0, height, doc.page.width, 3).fill(COLORS.accent);
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(band.shop, box.margin, 16, {
      width: box.width * 0.55,
      lineBreak: false,
      ellipsis: true,
    });
  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor('#D9DBF2')
    .text(band.title, box.margin, 40, {
      width: box.width * 0.55,
      lineBreak: false,
      ellipsis: true,
    });
  doc.fontSize(9).fillColor('#FFFFFF');
  band.lines.forEach((line, index) => {
    doc.text(line, box.margin + box.width * 0.55, 16 + index * 14, {
      width: box.width * 0.45,
      align: 'right',
      lineBreak: false,
      ellipsis: true,
    });
  });
  doc.fillColor(COLORS.text);
  doc.y = height + 18;
  doc.x = box.margin;
}

/** Numéro de page sur chaque page, une fois le document écrit. */
function addFooters(doc: PDFKit.PDFDocument, margin: number): void {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i += 1) {
    doc.switchToPage(range.start + i);
    // Le pied de page est écrit dans la marge du bas : sans ceci, pdfkit ajoute une page.
    doc.page.margins.bottom = 0;
    const y = doc.page.height - margin + 8;
    doc
      .moveTo(margin, y - 6)
      .lineTo(doc.page.width - margin, y - 6)
      .lineWidth(0.5)
      .strokeColor(COLORS.line)
      .stroke();
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(`Boutik · page ${i + 1} sur ${range.count}`, margin, y, {
        width: doc.page.width - margin * 2,
        align: 'right',
        lineBreak: false,
      });
  }
}
