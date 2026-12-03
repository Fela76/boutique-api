/**
 * Un rapport prêt à être imprimé ou exporté : le même contenu sert au PDF et à Excel, pour que
 * les deux fichiers disent toujours la même chose (RAP-05).
 */
export type CellKind = 'text' | 'money' | 'number';

export interface Column {
  header: string;
  kind: CellKind;
}

export type Cell = string | number | null;

export interface ReportSection {
  title: string;
  columns: Column[];
  rows: Cell[][];
  /** Une ligne de total sous le tableau, dans les mêmes colonnes. */
  total?: Cell[];
  /** Phrase affichée quand il n'y a aucune ligne. */
  empty: string;
}

export interface ReportDocument {
  /** « Rapport des ventes ». */
  title: string;
  shop: string;
  /** « Du 01/12/2026 au 31/12/2026 » ; vide pour un rapport sans période (dettes). */
  period: string | null;
  generatedAt: Date;
  /** Chiffres clés affichés en haut : [libellé, valeur]. */
  figures: { label: string; value: Cell; kind: CellKind }[];
  sections: ReportSection[];
}

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportedReport {
  content: Buffer;
  type: string;
  filename: string;
}
