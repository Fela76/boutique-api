/** Les valeurs d'une fiche, telles qu'on les compare : nombres, textes, booléens ou rien. */
export type FieldValue = string | number | boolean | null;
export type FieldValues = Readonly<Record<string, FieldValue>>;

export interface Conflict {
  field: string;
  /** Ce qui est gardé, et ce qui est abandonné. */
  kept: unknown;
  dropped: unknown;
}

export interface Resolution {
  changes: Record<string, unknown>;
  conflicts: Conflict[];
}

function comparable(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  return value ?? null;
}

function same(a: unknown, b: unknown): boolean {
  return comparable(a) === comparable(b);
}

/**
 * Une fiche modifiée sans Internet : `avant` dit ce que l'appareil voyait au moment de la
 * modification. Un champ que personne d'autre n'a touché s'applique. Un champ changé des
 * deux côtés va à la modification la plus récente, et le conflit est rendu pour être signalé.
 */
export function resolveChanges(
  changes: Readonly<Record<string, unknown>>,
  avant: Readonly<Record<string, unknown>>,
  current: FieldValues,
  serverIsNewer: boolean,
): Resolution {
  const resolved: Record<string, unknown> = {};
  const conflicts: Conflict[] = [];
  for (const [field, wanted] of Object.entries(changes)) {
    const now = current[field];
    const seen = avant[field];
    const touched =
      now !== undefined &&
      seen !== undefined &&
      !same(now, seen) &&
      !same(now, wanted);
    if (!touched) {
      resolved[field] = wanted;
      continue;
    }
    if (serverIsNewer) {
      conflicts.push({ field, kept: now, dropped: wanted });
    } else {
      resolved[field] = wanted;
      conflicts.push({ field, kept: wanted, dropped: now });
    }
  }
  return { changes: resolved, conflicts };
}

const LABELS: Readonly<Record<string, string>> = {
  nom: 'le nom',
  categoryId: 'la catégorie',
  supplierId: 'le fournisseur',
  prixVente: 'le prix de vente (détail)',
  prixMin: 'le prix minimum',
  prixGros: 'le prix de gros',
  prixMinGros: 'le prix minimum de gros',
  prixAchat: 'le prix d’achat',
  seuilAlerte: 'le seuil d’alerte',
  datePeremption: 'la date de péremption',
  codeBarres: 'le code-barres',
  actif: 'l’état (actif ou désactivé)',
  telephone: 'le téléphone',
  quartier: 'le quartier',
  adresse: 'l’adresse',
  observations: 'les observations',
  contact: 'le contact',
  email: 'l’e-mail',
  montant: 'le montant',
  moyen: 'le moyen de paiement',
  date: 'la date',
  description: 'la description',
  plafondRemisePct: 'le plafond de remise',
};

/** Ce qu'on montre au commerçant dans « À vérifier ». */
export function describeConflicts(
  nom: string,
  conflicts: readonly Conflict[],
): string {
  const parts = conflicts.map(({ field, kept, dropped }) => {
    const label = LABELS[field] ?? field;
    // Un identifiant ou un oui/non ne dit rien à lire : on nomme seulement le champ.
    if (field.endsWith('Id') || field === 'actif') return label;
    return `${label} (gardé : ${show(kept)}, au lieu de ${show(dropped)})`;
  });
  return `« ${nom} » a été modifié sur deux appareils : ${parts.join(' ; ')}.`;
}

function show(value: unknown): string {
  if (typeof value === 'string' && value !== '') return value;
  if (typeof value === 'number') return String(value);
  return 'vide';
}
