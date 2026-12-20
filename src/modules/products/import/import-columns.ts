import { normalizeName } from '../../../common/text/normalize-name';

/** Les colonnes que l'import comprend. */
export const COLUMN_KEYS = [
  'nom',
  'unite',
  'prixMin',
  'prixGros',
  'prixMinGros',
  'prixAchat',
  'categorie',
  'seuilAlerte',
  'datePeremption',
  'codeBarres',
] as const;
export type ColumnKey = (typeof COLUMN_KEYS)[number];

/** Sans ces colonnes, rien ne peut être importé : le fichier est refusé en entier. */
export const REQUIRED_COLUMNS: readonly ColumnKey[] = ['nom', 'unite'];

/** Les titres que l'on accepte pour chaque colonne (comparés sans accent ni casse). */
const ALIASES: Record<ColumnKey, readonly string[]> = {
  nom: ['nom', 'produit', 'designation', 'libelle', 'nom du produit'],
  unite: ['unite', 'unite de vente'],
  prixMin: ['prix minimum', 'prix min', 'minimum'],
  prixGros: ['prix gros', 'prix de gros', 'gros'],
  prixMinGros: [
    'prix minimum gros',
    'prix min gros',
    'minimum gros',
    'prix minimum de gros',
  ],
  prixAchat: ['prix d achat', 'prix achat', 'pa'],
  categorie: ['categorie'],
  seuilAlerte: ['seuil d alerte', 'seuil alerte', 'seuil'],
  datePeremption: ['date de peremption', 'date peremption', 'peremption'],
  codeBarres: ['code barres', 'code barre', 'codebarres', 'ean', 'code'],
};

/** « Prix d'achat » → `prix d achat` : minuscules, sans accent, ponctuation en espaces. */
export function normalizeHeader(title: string): string {
  return normalizeName(title)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface ColumnMap {
  /** Position de chaque colonne reconnue dans la ligne d'en-tête. */
  index: Partial<Record<ColumnKey, number>>;
  /** Colonnes obligatoires absentes du fichier. */
  missing: ColumnKey[];
}

/** Repère les colonnes d'après la ligne de titres ; l'ordre des colonnes n'a pas d'importance. */
export function mapHeaders(titles: readonly string[]): ColumnMap {
  const index: Partial<Record<ColumnKey, number>> = {};
  titles.forEach((title, position) => {
    const normalized = normalizeHeader(title);
    const key = COLUMN_KEYS.find((candidate) =>
      ALIASES[candidate].includes(normalized),
    );
    // La première colonne qui porte ce titre l'emporte.
    if (key !== undefined && index[key] === undefined) {
      index[key] = position;
    }
  });
  return {
    index,
    missing: REQUIRED_COLUMNS.filter((key) => index[key] === undefined),
  };
}

/** Titres affichés dans le message « colonne manquante » et dans le modèle à télécharger. */
export const COLUMN_TITLES: Record<ColumnKey, string> = {
  nom: 'Nom',
  unite: 'Unité',
  prixMin: 'Prix minimum',
  prixGros: 'Prix gros',
  prixMinGros: 'Prix minimum gros',
  prixAchat: "Prix d'achat",
  categorie: 'Catégorie',
  seuilAlerte: "Seuil d'alerte",
  datePeremption: 'Date de péremption',
  codeBarres: 'Code-barres',
};
