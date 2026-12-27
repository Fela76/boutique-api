/**
 * Données créées avec chaque boutique : unités de base (RG-17), catégories de
 * produits et catégories de dépenses, selon le PROFIL de la boutique (ADR 0013).
 * Utilisé par le seed aujourd'hui, et demain par l'inscription d'une boutique
 * (SaaS) : une seule source de vérité.
 *
 * Un profil ne fait que créer des données de départ : le patron peut ensuite
 * tout renommer, désactiver ou compléter.
 */
export interface DefaultUnit {
  code: string;
  nom: string;
  /** Accepte une quantité décimale (2,5 kg). */
  decimale: boolean;
}

/** Les profils connus ; mêmes valeurs que l'énumération `ProfilBoutique` de Prisma. */
export const SHOP_PROFILES = ['GENERAL', 'ELECTRONIQUE'] as const;
export type ShopProfile = (typeof SHOP_PROFILES)[number];

export interface ShopProfileData {
  units: readonly DefaultUnit[];
  /**
   * Vrai : les unités s'affichent dans l'ordre de la liste (`ordre` = 1, 2, 3…).
   * Faux : `ordre` reste 0 et l'affichage garde le tri par nom d'avant les profils.
   */
  orderedUnits: boolean;
  /** Catégories de produits proposées au premier lancement (CAT-02), un seul niveau. */
  productCategories: readonly string[];
  expenseCategories: readonly string[];
  /** Seuil d'alerte proposé par défaut à l'ajout rapide ; 0 = aucune alerte. */
  defaultThreshold: number;
}

const GENERAL_UNITS: readonly DefaultUnit[] = [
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

const ELECTRONIQUE_UNITS: readonly DefaultUnit[] = [
  { code: 'PIECE', nom: 'pièce', decimale: false },
  { code: 'PAIRE', nom: 'paire', decimale: false },
  { code: 'LOT', nom: 'lot', decimale: false },
  { code: 'BOITE', nom: 'boîte', decimale: false },
  { code: 'PAQUET', nom: 'paquet', decimale: false },
  { code: 'CARTON', nom: 'carton', decimale: false },
  { code: 'METRE', nom: 'mètre', decimale: true },
  { code: 'ROULEAU', nom: 'rouleau', decimale: false },
  { code: 'KIT', nom: 'kit', decimale: false },
  { code: 'SET', nom: 'set', decimale: false },
  { code: 'DOUZAINE', nom: 'douzaine', decimale: false },
];

export const SHOP_PROFILE_DATA: Readonly<Record<ShopProfile, ShopProfileData>> =
  {
    GENERAL: {
      units: GENERAL_UNITS,
      orderedUnits: false,
      productCategories: [
        'Alimentation',
        'Boissons',
        'Hygiène et beauté',
        'Entretien',
        'Quincaillerie',
        'Divers',
      ],
      expenseCategories: [
        'Loyer',
        'Électricité',
        'Transport',
        'Salaires',
        'Entretien',
        'Communication',
        'Réparations',
        'Autres dépenses',
      ],
      defaultThreshold: 0,
    },
    ELECTRONIQUE: {
      units: ELECTRONIQUE_UNITS,
      orderedUnits: true,
      productCategories: [
        'Téléphones',
        'Accessoires téléphone',
        'Audio',
        'Informatique',
        'TV et vidéo',
        'Électroménager cuisine',
        'Électroménager maison',
        'Éclairage',
        'Énergie et solaire',
        'Électricité et câblage',
        'Beauté et soins',
        'Montres et gadgets',
        'Jeux et consoles',
        'Pièces de rechange',
        'Divers',
      ],
      expenseCategories: [
        'Loyer',
        'Électricité',
        'Groupe électrogène et carburant',
        'Transport',
        'Douane et dédouanement',
        'Salaires',
        'Internet et crédit',
        'Réparations',
        'Emballages',
        'Autres dépenses',
      ],
      defaultThreshold: 2,
    },
  };

/**
 * Le profil demandé (valeur de `SEED_PROFIL`). Vide ou absent : `GENERAL`.
 * Une valeur inconnue est une erreur : mieux vaut s'arrêter que créer la mauvaise boutique.
 */
export function parseShopProfile(value: string | undefined): ShopProfile {
  const wanted = value?.trim().toUpperCase() ?? '';
  if (wanted === '') return 'GENERAL';
  const found = SHOP_PROFILES.find((profile) => profile === wanted);
  if (found === undefined) {
    throw new Error(
      `SEED_PROFIL « ${value ?? ''} » inconnu : valeurs possibles ${SHOP_PROFILES.join(', ')}.`,
    );
  }
  return found;
}

/** Les listes du profil `GENERAL` (compatibilité : l'import de gabarit s'en sert). */
export const DEFAULT_UNITS: readonly DefaultUnit[] = GENERAL_UNITS;
export const DEFAULT_PRODUCT_CATEGORIES: readonly string[] =
  SHOP_PROFILE_DATA.GENERAL.productCategories;
export const DEFAULT_EXPENSE_CATEGORIES: readonly string[] =
  SHOP_PROFILE_DATA.GENERAL.expenseCategories;
