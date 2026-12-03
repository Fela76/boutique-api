import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import type { ExportSalesQueryDto } from './dto/sale-admin.dto';
import {
  SALES_ADMIN_REPOSITORY,
  type ISalesAdminRepository,
} from './repositories/sales-admin-repository.interface';
import { buildSalesPdf, type SalesExportContent } from './sales-export-pdf';
import { buildSalesXlsx } from './sales-export-xlsx';
import { salesFilters } from './sales-filters';

/** Au-delà, l'export est tronqué : un fichier de plus de 5 000 lignes n'est plus lisible. */
export const EXPORT_MAX_ROWS = 5000;

export interface ExportedFile {
  content: Buffer;
  type: string;
  filename: string;
}

const XLSX_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function describe(query: ExportSalesQueryDto): string {
  const parts: string[] = [];
  if (query.from !== undefined || query.to !== undefined) {
    parts.push(
      `Période : ${query.from?.slice(0, 10) ?? '…'} au ${query.to?.slice(0, 10) ?? '…'}`,
    );
  }
  if (query.search !== undefined) parts.push(`Recherche : ${query.search}`);
  if (query.statut !== undefined) parts.push(`Statut : ${query.statut}`);
  if (query.moyen !== undefined) parts.push(`Moyen : ${query.moyen}`);
  if (query.type !== undefined) parts.push(`Type : ${query.type}`);
  return parts.length === 0 ? 'Toutes les ventes' : parts.join(' · ');
}

/**
 * Export de la liste filtrée en PDF ou Excel (HIS-03). Les mêmes filtres et le même tri
 * que `GET /sales` : ce qu'on voit à l'écran est ce qui sort.
 */
@Injectable()
export class SalesExportService {
  constructor(
    @Inject(SALES_ADMIN_REPOSITORY)
    private readonly repository: ISalesAdminRepository,
  ) {}

  async export(
    current: AuthenticatedUser,
    query: ExportSalesQueryDto,
    now: Date = new Date(),
  ): Promise<ExportedFile> {
    const filters = salesFilters(current, query);
    const [{ items }, totals, shop] = await Promise.all([
      this.repository.list(
        current.boutiqueId,
        filters,
        { skip: 0, take: EXPORT_MAX_ROWS },
        { by: query.sortBy, order: query.sortOrder },
      ),
      this.repository.summary(current.boutiqueId, filters),
      this.repository.shopName(current.boutiqueId),
    ]);
    const content: SalesExportContent = {
      shop,
      generatedAt: now,
      rows: items,
      totals,
      description: describe(query),
    };
    const stamp = now.toISOString().slice(0, 10);
    return query.format === 'pdf'
      ? {
          content: await buildSalesPdf(content),
          type: 'application/pdf',
          filename: `ventes-${stamp}.pdf`,
        }
      : {
          content: await buildSalesXlsx(content),
          type: XLSX_TYPE,
          filename: `ventes-${stamp}.xlsx`,
        };
  }
}
