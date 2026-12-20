import { COLUMN_KEYS, COLUMN_TITLES } from './import-columns';

/** Marque d'ordre des octets : sans elle, Excel lit un CSV UTF-8 en détruisant les accents. */
const BOM = String.fromCharCode(0xfeff);

const EXAMPLES: readonly (readonly string[])[] = [
  [
    'Savon Lux 125 g',
    'pièce',
    '2500',
    '2400',
    '2200',
    '1800',
    'Hygiène et beauté',
    '5',
    '31/03/2027',
    '6001234567890',
  ],
  [
    'Riz en vrac',
    'kg',
    '12000',
    '11500',
    '11000',
    '9000',
    'Alimentation',
    '10',
    '',
    '',
  ],
];

/**
 * Le modèle à télécharger : les titres des colonnes et deux lignes d'exemple, en
 * CSV UTF-8 séparé par des points-virgules (le format que l'Excel français ouvre
 * sans réglage). Les trois premières colonnes sont obligatoires.
 */
export function importTemplateCsv(): string {
  const header = COLUMN_KEYS.map((key) => COLUMN_TITLES[key]);
  const lines = [header, ...EXAMPLES].map((cells) => cells.join(';'));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
