import writeExcelFile from 'write-excel-file/node';
import type { SalesExportContent } from './sales-export-pdf';

const MONEY = '#,##0';

/** L'historique des ventes en Excel : une ligne par vente, les montants restent des nombres (HIS-03). */
export async function buildSalesXlsx(
  content: SalesExportContent,
): Promise<Buffer> {
  const header = [
    'Numéro',
    'Date',
    'Statut',
    'Vendeur',
    'Client',
    'Articles',
    'Total (GNF)',
    'Encaissé (GNF)',
    'Reste dû (GNF)',
  ].map((value) => ({ value, fontWeight: 'bold' as const }));
  const money = (value: bigint) => ({
    value: Number(value),
    type: Number,
    format: MONEY,
  });
  const rows = content.rows.map((row) => [
    row.numero,
    { value: row.occurredAt, type: Date, format: 'dd/mm/yyyy hh:mm' },
    row.statut === 'ANNULEE' ? 'Annulée' : 'Validée',
    row.vendeur,
    row.client ?? '',
    { value: row.articles, type: Number },
    money(row.total),
    money(row.montantRegle),
    money(row.resteDu),
  ]);
  return writeExcelFile([header, ...rows] as never).toBuffer();
}
