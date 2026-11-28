/**
 * Données créées avec chaque boutique : unités de base (RG-17) et catégories
 * de dépenses. Utilisé par le seed aujourd'hui, et demain par l'inscription
 * d'une boutique (SaaS) : une seule liste.
 */
export interface DefaultUnit {
  code: string;
  nom: string;
  /** Accepte une quantité décimale (2,5 kg). */
  decimale: boolean;
}

export const DEFAULT_UNITS: readonly DefaultUnit[] = [
  { code: 'PIECE', nom: 'pièce', decimale: false },
  { code: 'KG', nom: 'kg', decimale: true },
  { code: 'G', nom: 'g', decimale: true },
  { code: 'LITRE', nom: 'litre', decimale: true },
  { code: 'ML', nom: 'ml', decimale: true },
  { code: 'METRE', nom: 'mètre', decimale: true },
  { code: 'SAC', nom: 'sac', decimale: false },
  { code: 'CARTON', nom: 'carton', decimale: false },
  { code: 'PAQUET', nom: 'paquet', decimale: false },
  { code: 'BOITE', nom: 'boîte', decimale: false },
  { code: 'BOUTEILLE', nom: 'bouteille', decimale: false },
  { code: 'SACHET', nom: 'sachet', decimale: false },
  { code: 'BIDON', nom: 'bidon', decimale: false },
  { code: 'DOUZAINE', nom: 'douzaine', decimale: false },
  { code: 'LOT', nom: 'lot', decimale: false },
];

/**
 * Catégories de produits courantes proposées au premier lancement (CAT-02).
 * L'admin peut tout renommer ou désactiver.
 */
export const DEFAULT_PRODUCT_CATEGORIES: readonly string[] = [
  'Alimentation',
  'Boissons',
  'Hygiène et beauté',
  'Entretien',
  'Quincaillerie',
  'Divers',
];

export const DEFAULT_EXPENSE_CATEGORIES: readonly string[] = [
  'Loyer',
  'Électricité',
  'Transport',
  'Salaires',
  'Entretien',
  'Communication',
  'Réparations',
  'Autres dépenses',
];
