import type { Role } from '@prisma/client';

/**
 * Catalogue des permissions — source unique (repris de SmartSMS).
 *
 * Ajouter une permission = une entrée ici, puis l'attribuer aux rôles qui en
 * ont besoin. Le web reçoit la liste de l'utilisateur par `GET /auth/me` pour
 * cacher les actions interdites, mais seul le serveur décide.
 *
 * En V1, chaque rôle a une liste fixe. Ajouter gérant, caissier ou magasinier
 * reviendra à ajouter une entrée dans `ROLE_PERMISSIONS`.
 */
export const PERMISSIONS = {
  'boutique.read': 'Voir les informations de la boutique',
  'boutique.write': 'Modifier la boutique et ses réglages',
  'users.manage': 'Gérer les comptes',
  'devices.manage': 'Gérer les appareils',
  'units.read': 'Voir les unités',
  'units.write': 'Gérer les unités',
  'categories.read': 'Voir les catégories',
  'categories.write': 'Gérer les catégories',
  'products.read': 'Voir les produits et prix de vente',
  'products.read-cost': "Voir les prix d'achat",
  'products.write': 'Créer et modifier les produits',
  'products.quick-create': 'Ajouter un produit avec son stock (ajout rapide)',
  'stock.read': 'Voir le stock, sa valeur et ses mouvements',
  'stock.adjust': 'Enregistrer une sortie ou une correction de stock',
  'stock.quick-add': 'Ajouter du stock à un produit (arrivage sans achat)',
  'stock.reverse': 'Annuler un mouvement de stock',
  'inventories.manage': 'Faire et valider un inventaire',
  'sales.create': 'Enregistrer une vente',
  'sales.read-own': 'Voir ses propres ventes',
  'sales.read-all': 'Voir toutes les ventes',
  'sales.cancel': 'Annuler une vente',
  'sales.export': 'Exporter l’historique des ventes',
  'customers.create': 'Créer un client',
  'customers.read': 'Voir les clients et leurs dettes',
  'customers.payments': 'Encaisser un remboursement de dette',
  'suppliers.manage': 'Gérer les fournisseurs et leurs paiements',
  'purchases.manage': 'Gérer les achats',
  'expenses.manage': 'Gérer les dépenses',
  'reports.read': 'Voir les rapports',
  'reports.read-own': 'Voir son résumé du jour',
  'sync.push': 'Envoyer des opérations hors ligne',
  'anomalies.manage': 'Traiter les anomalies de synchronisation',
  'records.delete': 'Supprimer une fiche sans historique',
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionKey[];

export const ROLE_PERMISSIONS: Readonly<
  Record<Role, readonly PermissionKey[]>
> = {
  ADMIN: ALL_PERMISSIONS,
  VENDEUR: [
    'boutique.read',
    'units.read',
    'categories.read',
    'products.read',
    'products.quick-create',
    'stock.quick-add',
    'sales.create',
    'sales.read-own',
    'customers.create',
    'reports.read-own',
    'sync.push',
  ],
};

export function permissionsOf(role: Role): readonly PermissionKey[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: Role, permission: PermissionKey): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
