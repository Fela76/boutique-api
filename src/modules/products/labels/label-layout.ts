/**
 * Mise en page des étiquettes sur du papier A4 (PRD-04), en points PDF
 * (1 pt = 1/72 pouce). Une grille de 3 colonnes × 8 lignes : 24 étiquettes de
 * 70 × 37 mm par page, à imprimer à 100 % puis à découper.
 */
export const A4 = { width: 595.28, height: 841.89 } as const;
export const COLUMNS = 3;
export const ROWS = 8;
export const LABELS_PER_PAGE = COLUMNS * ROWS;
export const MAX_COPIES = 240;

export interface LabelBox {
  /** Numéro de page, à partir de 0. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** L'emplacement de chacune des `copies` étiquettes, ligne par ligne, page après page. */
export function labelBoxes(copies: number): LabelBox[] {
  const width = A4.width / COLUMNS;
  const height = A4.height / ROWS;
  return Array.from({ length: copies }, (_, index) => {
    const inPage = index % LABELS_PER_PAGE;
    return {
      page: Math.floor(index / LABELS_PER_PAGE),
      x: (inPage % COLUMNS) * width,
      y: Math.floor(inPage / COLUMNS) * height,
      width,
      height,
    };
  });
}

/** Nombre de pages nécessaires pour `copies` étiquettes. */
export function pageCount(copies: number): number {
  return Math.max(1, Math.ceil(copies / LABELS_PER_PAGE));
}
