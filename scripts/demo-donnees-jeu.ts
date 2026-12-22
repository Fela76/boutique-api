/** Le jeu de démonstration : personnes, dépenses et paniers de vente (les produits sont dans `demo-catalogue.ts`). */

export type Basket = { slug: string; qty: number }[];

export const SUPPLIERS = [
  {
    nom: 'Grossiste Diallo & Fils',
    telephone: '622 11 22 33',
    quartier: 'Madina',
  },
  {
    nom: 'SOBRAGUI Distribution',
    telephone: '628 40 50 60',
    quartier: 'Kaloum',
  },
  { nom: 'Importations Bah', telephone: '655 70 80 90', quartier: 'Matoto' },
];

export const CUSTOMERS = [
  { nom: 'Mamadou Diallo', telephone: '622 11 22 33', quartier: 'Ratoma' },
  { nom: 'Fatoumata Camara', telephone: '664 22 33 44', quartier: 'Madina' },
  { nom: 'Ibrahima Sow', telephone: '621 55 66 77', quartier: 'Kaloum' },
  { nom: 'Aïssatou Barry', telephone: '666 12 34 56', quartier: 'Matoto' },
  { nom: 'Mariam Bangoura', telephone: '620 98 76 54', quartier: 'Dixinn' },
  { nom: 'Ousmane Condé', telephone: '657 43 21 09', quartier: 'Ratoma' },
];

export const EXPENSES = [
  {
    categorie: 'Loyer',
    montant: 1_500_000,
    moyen: 'ESPECES',
    description: 'Loyer du mois',
    jours: 20,
  },
  {
    categorie: 'Électricité',
    montant: 280_000,
    moyen: 'ORANGE_MONEY',
    description: 'Facture EDG',
    jours: 12,
  },
  {
    categorie: 'Transport',
    montant: 75_000,
    moyen: 'ESPECES',
    description: 'Livraison de marchandises',
    jours: 6,
  },
  {
    categorie: 'Communication',
    montant: 50_000,
    moyen: 'ORANGE_MONEY',
    description: 'Crédit téléphone',
    jours: 4,
  },
  {
    categorie: 'Salaires',
    montant: 900_000,
    moyen: 'ESPECES',
    description: 'Aide-vendeur',
    jours: 3,
  },
  {
    categorie: 'Autres dépenses',
    montant: 35_000,
    moyen: 'ESPECES',
    description: 'Sacs et emballages',
    jours: 1,
  },
];

export const BASKETS: Basket[] = [
  [
    { slug: 'coca', qty: 3 },
    { slug: 'savon', qty: 2 },
  ],
  [
    { slug: 'riz-parfume', qty: 1 },
    { slug: 'huile', qty: 2 },
  ],
  [{ slug: 'eau', qty: 6 }],
  [
    { slug: 'sucre', qty: 2 },
    { slug: 'farine', qty: 1 },
    { slug: 'tomate', qty: 4 },
  ],
  [
    { slug: 'lessive', qty: 1 },
    { slug: 'javel', qty: 1 },
  ],
  [
    { slug: 'lait', qty: 2 },
    { slug: 'the', qty: 1 },
  ],
  [
    { slug: 'piles', qty: 2 },
    { slug: 'ampoule', qty: 1 },
  ],
  [
    { slug: 'spaghetti', qty: 3 },
    { slug: 'sardines', qty: 3 },
    { slug: 'cubes', qty: 1 },
  ],
  [
    { slug: 'nivea', qty: 1 },
    { slug: 'shampoing', qty: 1 },
  ],
  [{ slug: 'riz-local', qty: 1 }],
];
