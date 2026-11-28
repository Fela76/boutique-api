/**
 * Coût de revient d'une réception (RG-06, RG-22), sans base ni effet de bord.
 *
 * Les frais d'une réception (transport, manutention) sont répartis sur ses
 * lignes au prorata de leur valeur. La somme des parts est exactement égale
 * aux frais : le franc qui reste après arrondi va aux plus grands restes.
 *
 * Coût de revient unitaire = (valeur reçue de la ligne + sa part de frais)
 * ÷ quantité reçue, arrondi au franc.
 */
export class CostAllocationError extends Error {}

export interface ReceivedLine {
  /** Quantité reçue, en unité de base. */
  quantite: number;
  /** Coût unitaire hors frais, en GNF par unité de base. */
  coutUnitaire: number;
}

export interface AllocatedLine {
  /** Part des frais attribuée à la ligne, en GNF. */
  frais: number;
  /** Coût de revient par unité de base, frais compris. */
  coutRevientUnitaire: number;
}

const MILLI = 1000;

function lineValue(line: ReceivedLine): number {
  return Math.round(
    (Math.round(line.quantite * MILLI) * line.coutUnitaire) / MILLI,
  );
}

export function allocateReceptionFees(
  lines: readonly ReceivedLine[],
  frais: number,
): AllocatedLine[] {
  if (!Number.isInteger(frais) || frais < 0) {
    throw new CostAllocationError(
      'Les frais sont un montant entier positif ou nul.',
    );
  }
  if (lines.some((line) => line.quantite <= 0)) {
    throw new CostAllocationError(
      'Chaque ligne reçue a une quantité positive.',
    );
  }
  const values = lines.map(lineValue);
  const totalValue = values.reduce((sum, value) => sum + value, 0);

  const shares = shareFees(values, totalValue, frais);
  return lines.map((line, index) => {
    const value = values.at(index) ?? 0;
    const share = shares.at(index) ?? 0;
    return {
      frais: share,
      coutRevientUnitaire: Math.round((value + share) / line.quantite),
    };
  });
}

/** Méthode des plus grands restes : la somme des parts vaut `frais`. */
function shareFees(
  values: readonly number[],
  totalValue: number,
  frais: number,
): number[] {
  if (frais === 0 || values.length === 0) {
    return values.map(() => 0);
  }
  // Marchandise gratuite : frais répartis à parts égales.
  const weights = totalValue === 0 ? values.map(() => 1) : values;
  const totalWeight = totalValue === 0 ? values.length : totalValue;

  const raw = weights.map((weight) => (weight * frais) / totalWeight);
  const floors = raw.map((value) => Math.floor(value));
  let remainder = frais - floors.reduce((sum, value) => sum + value, 0);

  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (remainder === 0) break;
    floors.splice(index, 1, (floors.at(index) ?? 0) + 1);
    remainder -= 1;
  }
  return floors;
}
