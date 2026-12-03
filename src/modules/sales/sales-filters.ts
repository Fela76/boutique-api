import { hasPermission } from '../../common/access/permission-catalog';
import type { AuthenticatedUser } from '../../types/auth';
import type { ListSalesQueryDto } from './dto/sale-admin.dto';
import type { SaleListFilters } from './repositories/sales-admin-repository.interface';

/**
 * Les filtres de la requête, tels que le dépôt les comprend. Un vendeur est toujours
 * limité à ses ventes ; l'admin peut cibler un vendeur (HIS-02).
 */
export function salesFilters(
  current: AuthenticatedUser,
  query: ListSalesQueryDto,
): SaleListFilters {
  return {
    ...(hasPermission(current.role, 'sales.read-all')
      ? query.vendeurId !== undefined
        ? { userId: query.vendeurId }
        : {}
      : { userId: current.userId }),
    ...(query.from !== undefined ? { from: new Date(query.from) } : {}),
    ...(query.to !== undefined ? { to: new Date(query.to) } : {}),
    ...(query.search !== undefined ? { search: query.search } : {}),
    ...(query.productId !== undefined ? { productId: query.productId } : {}),
    ...(query.statut !== undefined ? { statut: query.statut } : {}),
    ...(query.deviceId !== undefined ? { deviceId: query.deviceId } : {}),
    ...(query.moyen !== undefined ? { moyen: query.moyen } : {}),
    ...(query.type !== undefined ? { type: query.type } : {}),
    ...(query.customerId !== undefined ? { customerId: query.customerId } : {}),
    ...(query.categoryId !== undefined ? { categoryId: query.categoryId } : {}),
    ...(query.minTotal !== undefined ? { minTotal: query.minTotal } : {}),
    ...(query.maxTotal !== undefined ? { maxTotal: query.maxTotal } : {}),
  };
}
