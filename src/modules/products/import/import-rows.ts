import { normalizeName } from '../../../common/text/normalize-name';
import type { NewProduct } from '../repositories/products-repository.interface';
import type { RawRow } from './import-parser';
import { parseAmount, parseDate, parseQuantity } from './import-values';

export interface UnitRef {
  id: string;
  code: string;
  nom: string;
  decimale: boolean;
  actif: boolean;
}

export interface CategoryRef {
  id: string;
  nom: string;
  actif: boolean;
}

/** Ce que la base sait déjà : de quoi vérifier le fichier sans l'interroger ligne par ligne. */
export interface ImportReference {
  units: readonly UnitRef[];
  categories: readonly CategoryRef[];
  /** Codes-barres déjà portés par un produit actif (ou son conditionnement) → nom du produit. */
  usedBarcodes: ReadonlyMap<string, string>;
}

export interface ImportRowError {
  ligne: number;
  produit: string | null;
  message: string;
}

export interface ValidImportRow {
  ligne: number;
  product: NewProduct;
}

export interface ValidationResult {
  valid: ValidImportRow[];
  errors: ImportRowError[];
}

const MAX_AMOUNT = 1_000_000_000_000;

/**
 * Le résultat d'un contrôle : une valeur (de repli si la cellule est invalide) et,
 * le cas échéant, le problème à signaler. Sans problème, la valeur est la bonne.
 */
interface Checked<T> {
  value: T;
  problem?: string;
}

/** Les unités se retrouvent par leur nom (« pièce ») ou leur code (`PIECE`), sans accent ni casse. */
function indexUnits(units: readonly UnitRef[]): Map<string, UnitRef> {
  const index = new Map<string, UnitRef>();
  for (const unit of units) index.set(normalizeName(unit.code), unit);
  for (const unit of units) index.set(normalizeName(unit.nom), unit);
  return index;
}

function checkName(name: string): Checked<string> {
  return name.length < 2 || name.length > 120
    ? { value: name, problem: 'Le nom doit avoir entre 2 et 120 caractères.' }
    : { value: name };
}

function checkUnit(
  text: string,
  units: Map<string, UnitRef>,
): Checked<UnitRef | undefined> {
  if (text === '') {
    return { value: undefined, problem: "L'unité est obligatoire." };
  }
  const unit = units.get(normalizeName(text));
  if (unit === undefined) {
    return { value: undefined, problem: `Unité « ${text} » inconnue.` };
  }
  if (!unit.actif) {
    return { value: unit, problem: `Unité « ${unit.nom} » désactivée.` };
  }
  return { value: unit };
}

function checkPrice(text: string, label: string): Checked<bigint> {
  const amount = parseAmount(text);
  if (amount === null || amount > MAX_AMOUNT) {
    return {
      value: 0n,
      problem: `${label} : un montant entier en GNF (par exemple 2500).`,
    };
  }
  return { value: BigInt(amount) };
}

/** Le prix d'achat est facultatif : vide, il vaut 0. */
function checkOptionalPrice(text: string): Checked<bigint> {
  return text === '' ? { value: 0n } : checkPrice(text, "Prix d'achat");
}

function checkCategory(
  text: string,
  categories: Map<string, CategoryRef>,
): Checked<string | null> {
  if (text === '') return { value: null };
  const category = categories.get(normalizeName(text));
  if (category === undefined) {
    return { value: null, problem: `Catégorie « ${text} » inconnue.` };
  }
  if (!category.actif) {
    return {
      value: null,
      problem: `Catégorie « ${category.nom} » désactivée.`,
    };
  }
  return { value: category.id };
}

/** RG-17 : une quantité décimale n'a de sens que pour une unité au poids, au volume ou à la longueur. */
function checkThreshold(
  text: string,
  unit: UnitRef | undefined,
): Checked<number> {
  if (text === '') return { value: 0 };
  const threshold = parseQuantity(text);
  if (threshold === null) {
    return {
      value: 0,
      problem: "Seuil d'alerte : un nombre positif, 3 décimales au plus.",
    };
  }
  if (unit !== undefined && !unit.decimale && !Number.isInteger(threshold)) {
    return {
      value: 0,
      problem: `L'unité « ${unit.nom} » se compte en entiers : le seuil ${text} n'est pas permis.`,
    };
  }
  return { value: threshold };
}

function checkDate(text: string): Checked<Date | null> {
  if (text === '') return { value: null };
  const date = parseDate(text);
  return date === null
    ? {
        value: null,
        problem: 'Date de péremption invalide (jj/mm/aaaa ou aaaa-mm-jj).',
      }
    : { value: date };
}

/** Un prix de gros est facultatif : une case vide veut dire « le prix détail s'applique ». */
function checkGros(text: string, titre: string): Checked<bigint | null> {
  return text.trim() === '' ? { value: null } : checkPrice(text, titre);
}

/** Le prix minimum est facultatif : une case vide veut dire « pas de minimum » (RG-26). */
function checkMinimum(text: string): Checked<bigint | null> {
  return text.trim() === ''
    ? { value: null }
    : checkPrice(text, 'Prix minimum');
}

/** RG-15 : un code ne peut pas être attribué à deux produits actifs, ni apparaître deux fois dans le fichier. */
function checkBarcode(
  code: string,
  reference: ImportReference,
  claimed: ReadonlyMap<string, number>,
): Checked<string | null> {
  if (code === '') return { value: null };
  if (code.length < 3 || code.length > 64) {
    return { value: null, problem: 'Code-barres : entre 3 et 64 caractères.' };
  }
  const line = claimed.get(code);
  if (line !== undefined) {
    return {
      value: null,
      problem: `Code-barres déjà présent à la ligne ${line}.`,
    };
  }
  const owner = reference.usedBarcodes.get(code);
  return owner === undefined
    ? { value: code }
    : {
        value: null,
        problem: `Ce code-barres est déjà utilisé par « ${owner} ».`,
      };
}

/**
 * Contrôle chaque ligne avec les mêmes règles que le formulaire de produit.
 * Une ligne en erreur est listée avec ses problèmes ; elle n'empêche jamais les autres,
 * et ne « réserve » pas son code-barres : seules les lignes retenues le font.
 */
export function validateRows(
  rows: readonly RawRow[],
  reference: ImportReference,
): ValidationResult {
  const units = indexUnits(reference.units);
  const categories = new Map(
    reference.categories.map((category) => [
      normalizeName(category.nom),
      category,
    ]),
  );
  const claimed = new Map<string, number>();
  const result: ValidationResult = { valid: [], errors: [] };

  for (const { line, values } of rows) {
    const nom = checkName(values.nom ?? '');
    const unit = checkUnit(values.unite ?? '', units);
    const prixMin = checkMinimum(values.prixMin ?? '');
    const prixGros = checkGros(values.prixGros ?? '', 'Prix gros');
    const prixMinGros = checkGros(
      values.prixMinGros ?? '',
      'Prix minimum gros',
    );
    const grosOrder =
      prixGros.value !== null &&
      prixMinGros.value !== null &&
      prixMinGros.value > prixGros.value
        ? {
            value: null,
            problem: 'Prix minimum gros : pas plus haut que le prix gros.',
          }
        : { value: null };
    const prixAchat = checkOptionalPrice(values.prixAchat ?? '');
    const category = checkCategory(values.categorie ?? '', categories);
    const threshold = checkThreshold(values.seuilAlerte ?? '', unit.value);
    const expiry = checkDate(values.datePeremption ?? '');
    const code = checkBarcode(values.codeBarres ?? '', reference, claimed);

    const problems = [
      nom,
      unit,
      prixMin,
      prixGros,
      prixMinGros,
      grosOrder,
      prixAchat,
      category,
      threshold,
      expiry,
      code,
    ]
      .map((check) => check.problem)
      .filter((problem): problem is string => problem !== undefined);

    if (problems.length > 0 || unit.value === undefined) {
      result.errors.push({
        ligne: line,
        produit: nom.value === '' ? null : nom.value,
        message: problems.join(' '),
      });
      continue;
    }
    if (code.value !== null) claimed.set(code.value, line);
    result.valid.push({
      ligne: line,
      product: {
        nom: nom.value,
        unitId: unit.value.id,
        categoryId: category.value,
        supplierId: null,
        prixVente: null,
        prixMin: prixMin.value,
        prixGros: prixGros.value,
        prixMinGros: prixMinGros.value,
        prixAchat: prixAchat.value,
        seuilAlerte: threshold.value,
        datePeremption: expiry.value,
        codeBarres: code.value,
        imageUrl: null,
      },
    });
  }
  return result;
}
