import writeExcelFile from 'write-excel-file/node';
import { safeCell } from '../../../common/validation/export-safe';
import type { Cell, CellKind, ReportDocument } from './report-document';

const MONEY = '#,##0';
const NUMBER = '#,##0.###';

const HEADER_FILL = '#ECEAF5';
const BRAND = '#262B55';

type XlsxCell = {
  value: string | number;
  type?: typeof Number;
  format?: string;
  fontWeight?: 'bold';
  fontSize?: number;
  textColor?: string;
  backgroundColor?: string;
  align?: 'left' | 'center' | 'right';
} | null;

function toCell(value: Cell, kind: CellKind, bold = false): XlsxCell {
  if (value === null) return null;
  const style = bold ? { fontWeight: 'bold' as const } : {};
  if (typeof value === 'string') return { value: safeCell(value), ...style };
  return {
    value,
    type: Number,
    format: kind === 'money' ? MONEY : NUMBER,
    ...style,
  };
}

/**
 * Le rapport en Excel : une seule feuille, les mêmes blocs que le PDF l'un sous l'autre. Les montants
 * restent des nombres pour qu'on puisse calculer dessus.
 */
export async function buildReportXlsx(report: ReportDocument): Promise<Buffer> {
  const sheet: XlsxCell[][] = [
    [
      {
        value: report.shop,
        fontWeight: 'bold',
        fontSize: 16,
        textColor: BRAND,
      },
    ],
    [{ value: report.title, fontWeight: 'bold', fontSize: 12 }],
    ...(report.period !== null ? [[{ value: report.period } as XlsxCell]] : []),
    [
      {
        value: `Exporté le ${report.generatedAt.toISOString().slice(0, 16).replace('T', ' ')}`,
      },
    ],
    [],
    ...report.figures.map((f) => [
      { value: f.label },
      toCell(f.value, f.kind, true),
    ]),
  ];
  for (const section of report.sections) {
    sheet.push(
      [],
      [
        {
          value: section.title,
          fontWeight: 'bold',
          fontSize: 12,
          textColor: BRAND,
        },
      ],
    );
    if (section.rows.length === 0) {
      sheet.push([{ value: section.empty }]);
      continue;
    }
    sheet.push(
      section.columns.map((c, i) => ({
        value: c.header,
        fontWeight: 'bold' as const,
        backgroundColor: HEADER_FILL,
        textColor: BRAND,
        align: i === 0 ? ('left' as const) : ('right' as const),
      })),
    );
    for (const row of section.rows) {
      sheet.push(section.columns.map((c, i) => toCell(row[i] ?? null, c.kind)));
    }
    if (section.total !== undefined) {
      const total = section.total;
      sheet.push(
        section.columns.map((c, i) => toCell(total[i] ?? null, c.kind, true)),
      );
    }
  }
  const widest = Math.max(1, ...report.sections.map((s) => s.columns.length));
  const columns = Array.from({ length: Math.max(widest, 2) }, (_, i) => ({
    width: i === 0 ? 38 : 20,
  }));
  return writeExcelFile(sheet, { columns }).toBuffer();
}
