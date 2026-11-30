import { BarcodeRenderError, renderBarcode } from './barcode-image';
import { buildLabelsPdf, NBSP, pdfAmount } from './labels-pdf';

const NARROW_NBSP = String.fromCharCode(0x202f);

/** Nombre de pages d'un PDF : les objets « /Type /Page » (pas « /Pages »). */
function pagesOf(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type \/Page(?!s)/g) ?? []).length;
}

describe('pdfAmount', () => {
  it('groupe les milliers avec une espace insécable simple, compatible avec les polices PDF', () => {
    expect(pdfAmount(125000)).toBe(`125${NBSP}000${NBSP}GNF`);
    expect(pdfAmount(500)).toBe(`500${NBSP}GNF`);
    expect(pdfAmount(1234567)).toBe(`1${NBSP}234${NBSP}567${NBSP}GNF`);
    expect(pdfAmount(0)).toBe(`0${NBSP}GNF`);
  });

  it("n'emploie jamais l'espace fine (U+202F) que les polices de base ne savent pas écrire", () => {
    expect(pdfAmount(98765432)).not.toContain(NARROW_NBSP);
  });
});

describe('renderBarcode', () => {
  it('dessine un EAN-13 valide en PNG', async () => {
    const png = await renderBarcode('2000000000015');

    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });

  it("dessine en Code 128 un code qui n'est pas un EAN-13", async () => {
    const png = await renderBarcode('ABC-123');

    expect(png.subarray(1, 4).toString()).toBe('PNG');
  });

  it('refuse un code que le dessin ne sait pas représenter', async () => {
    await expect(renderBarcode('')).rejects.toBeInstanceOf(BarcodeRenderError);
  });
});

describe('buildLabelsPdf', () => {
  const content = async () => ({
    title: 'Eau minérale 1,5 l — Carton de 6',
    price: 24000,
    barcode: await renderBarcode('2000000000015'),
  });

  it('produit un vrai PDF', async () => {
    const pdf = await buildLabelsPdf(await content(), 3);

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-6).toString()).toContain('%%EOF');
  });

  it('une page jusqu’à 24 étiquettes, puis une page de plus', async () => {
    const data = await content();

    expect(pagesOf(await buildLabelsPdf(data, 1))).toBe(1);
    expect(pagesOf(await buildLabelsPdf(data, 24))).toBe(1);
    expect(pagesOf(await buildLabelsPdf(data, 25))).toBe(2);
    expect(pagesOf(await buildLabelsPdf(data, 72))).toBe(3);
  });

  it('ne recopie pas le dessin du code à chaque étiquette : le fichier reste léger', async () => {
    const data = await content();
    const one = await buildLabelsPdf(data, 1);
    const many = await buildLabelsPdf(data, 240);

    // 240 étiquettes ne pèsent pas 240 fois une seule.
    expect(many.length).toBeLessThan(one.length * 20);
  });
});
