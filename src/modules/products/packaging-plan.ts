import { BadRequestException, HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { normalizeName } from '../../common/text/normalize-name';
import type { PackagingInputDto } from './dto/packaging.dto';
import { assertPackagingQuantity, PackagingError } from './packaging';
import type {
  PackagingPlan,
  PackagingRow,
  PackagingWrite,
} from './repositories/packagings-repository.interface';

/** Une ligne de la requête, nettoyée et validée. */
export interface PackagingInput extends PackagingWrite {
  id?: string;
  /** L'identifiant à donner à la ligne si elle est créée. */
  nouvelId?: string;
}

/** Nettoie la ligne et applique RG-21 : un nombre entier d'unités, supérieur à 1. */
export function normalizeInput(input: PackagingInputDto): PackagingInput {
  const nom = input.nom.trim();
  if (nom === '') {
    throw new BadRequestException(
      'Indiquez un nom pour chaque conditionnement.',
    );
  }
  try {
    assertPackagingQuantity(input.quantiteBase);
  } catch (error) {
    if (error instanceof PackagingError) {
      throw new AppException({
        code: ErrorCode.PACKAGING_INVALID_QUANTITY,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        message: `« ${nom} » : ${error.message}`,
      });
    }
    throw error;
  }
  const prixVente =
    input.prixVente === undefined || input.prixVente === null
      ? null
      : BigInt(input.prixVente);
  const prixMin =
    input.prixMin === undefined || input.prixMin === null
      ? null
      : BigInt(input.prixMin);
  const prixGros =
    input.prixGros === undefined || input.prixGros === null
      ? null
      : BigInt(input.prixGros);
  const prixMinGros =
    input.prixMinGros === undefined || input.prixMinGros === null
      ? null
      : BigInt(input.prixMinGros);
  const code = input.codeBarres?.trim();
  return {
    ...(input.id !== undefined ? { id: input.id } : {}),
    ...(input.nouvelId !== undefined ? { nouvelId: input.nouvelId } : {}),
    nom,
    quantiteBase: input.quantiteBase,
    prixVente,
    prixMin,
    prixGros,
    prixMinGros,
    codeBarres: code === undefined || code === '' ? null : code,
  };
}

/** Deux lignes de la même requête ne portent ni le même nom, ni le même code. */
export function assertNoDuplicates(
  inputs: readonly PackagingInput[],
  productId: string,
): void {
  const names = new Set<string>();
  const codes = new Set<string>();
  for (const input of inputs) {
    const name = normalizeName(input.nom);
    if (names.has(name)) {
      throw new AppException({
        code: ErrorCode.NAME_ALREADY_USED,
        status: HttpStatus.CONFLICT,
        message: `Deux conditionnements portent le nom « ${input.nom} ».`,
      });
    }
    names.add(name);
    if (input.codeBarres !== null) {
      if (codes.has(input.codeBarres)) {
        throw new AppException({
          code: ErrorCode.BARCODE_ALREADY_USED,
          status: HttpStatus.CONFLICT,
          message: `Deux conditionnements portent le code ${input.codeBarres}.`,
          details: { productId },
        });
      }
      codes.add(input.codeBarres);
    }
  }
}

/**
 * Compare la liste demandée à l'existant : mise à jour (par identifiant, sinon
 * par nom), création, et désactivation de ce qui disparaît. Rien ne se supprime :
 * des ventes et des achats peuvent y faire référence.
 */
export function buildPlan(
  existing: readonly PackagingRow[],
  inputs: readonly PackagingInput[],
): PackagingPlan {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const byName = new Map(existing.map((row) => [normalizeName(row.nom), row]));
  const plan: PackagingPlan = { create: [], update: [], deactivate: [] };
  const matched = new Set<string>();

  for (const { id: known, nouvelId, ...data } of inputs) {
    // Rejeu : la ligne créée par l'appareil existe déjà sous son identifiant.
    const replayed = nouvelId !== undefined && byId.has(nouvelId);
    const id = replayed ? nouvelId : known;
    const holder = byName.get(normalizeName(data.nom));
    const target = id === undefined ? holder : byId.get(id);
    if (id !== undefined && target === undefined) {
      throw new BadRequestException('Conditionnement inconnu pour ce produit.');
    }
    if (target === undefined) {
      plan.create.push(
        nouvelId === undefined ? data : { ...data, id: nouvelId },
      );
      continue;
    }
    if (holder !== undefined && holder.id !== target.id) {
      throw new AppException({
        code: ErrorCode.NAME_ALREADY_USED,
        status: HttpStatus.CONFLICT,
        message: `Le nom « ${holder.nom} » est déjà pris par un autre conditionnement${holder.actif ? '' : ' désactivé'}.`,
      });
    }
    if (matched.has(target.id)) {
      throw new BadRequestException('Un conditionnement apparaît deux fois.');
    }
    matched.add(target.id);
    plan.update.push({ id: target.id, data });
  }
  plan.deactivate = existing
    .filter((row) => row.actif && !matched.has(row.id))
    .map((row) => row.id);
  return plan;
}
