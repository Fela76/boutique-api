import {
  hasPermission,
  PERMISSIONS,
  ROLE_PERMISSIONS,
} from './permission-catalog';

describe('permission-catalog', () => {
  it("donne toutes les permissions à l'admin", () => {
    expect(ROLE_PERMISSIONS.ADMIN).toHaveLength(
      Object.keys(PERMISSIONS).length,
    );
  });

  it("refuse au vendeur l'annulation et le prix d'achat (RG-11, SYN-04)", () => {
    expect(hasPermission('VENDEUR', 'sales.cancel')).toBe(false);
    expect(hasPermission('VENDEUR', 'products.read-cost')).toBe(false);
  });

  it('permet au vendeur de vendre et de créer un client', () => {
    expect(hasPermission('VENDEUR', 'sales.create')).toBe(true);
    expect(hasPermission('VENDEUR', 'customers.create')).toBe(true);
  });

  it('ne contient aucune permission hors catalogue', () => {
    const connues = new Set(Object.keys(PERMISSIONS));
    for (const liste of Object.values(ROLE_PERMISSIONS)) {
      for (const permission of liste) {
        expect(connues.has(permission)).toBe(true);
      }
    }
  });
});
