import writeExcelFile from 'write-excel-file/node';
import { safeCell } from '../../common/validation/export-safe';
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
    'À crédit (GNF)',
  ].map((value, index) => ({
    value,
    fontWeight: 'bold' as const,
    backgroundColor: '#ECEAF5',
    textColor: '#262B55',
    align: index >= 5 ? ('right' as const) : ('left' as const),
  }));
  const money = (value: bigint) => ({
    value: Number(value),
    type: Number,
    format: MONEY,
  });
  const rows = content.rows.map((row) => [
    safeCell(row.numero),
    { value: row.occurredAt, type: Date, format: 'dd/mm/yyyy hh:mm' },
    row.statut === 'ANNULEE' ? 'Annulée' : 'Validée',
    safeCell(row.vendeur),
    safeCell(row.client ?? ''),
    { value: row.articles, type: Number },
    money(row.total),
    money(row.montantRegle),
    money(row.resteDu),
  ]);
  const totals = content.totals;
  const bold = (value: number | string) => ({
    value,
    fontWeight: 'bold' as const,
    ...(typeof value === 'number' ? { type: Number, format: MONEY } : {}),
  });
  const footer = [
    bold('Total'),
    '',
    '',
    '',
    '',
    bold(totals.nombre),
    bold(Number(totals.total)),
    bold(Number(totals.encaisse)),
    bold(Number(totals.credit)),
  ];
  const columns = [
    { width: 14 },
    { width: 18 },
    { width: 11 },
    { width: 20 },
    { width: 26 },
    { width: 10 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];
  return writeExcelFile([header, ...rows, footer] as never, {
    columns,
    stickyRowsCount: 1,
  }).toBuffer();
}
