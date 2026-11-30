import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../../types/auth';
import type { ImportReportDto } from './dto/import.dto';
import { ImportFileError, parseImportFile } from './import/import-parser';
import { validateRows } from './import/import-rows';
import {
  IMPORT_REPOSITORY,
  ImportConflictError,
  type IImportRepository,
} from './repositories/import-repository.interface';

/**
 * Import de produits depuis un fichier CSV ou Excel (PRD-07). Chaque ligne est
 * contrôlée comme dans le formulaire ; les lignes en erreur sont listées sans
 * bloquer les autres. Les lignes valides sont enregistrées ensemble, en une
 * transaction : tout ou rien.
 */
@Injectable()
export class ProductsImportService {
  constructor(
    @Inject(IMPORT_REPOSITORY) private readonly repository: IImportRepository,
  ) {}

  async run(
    current: AuthenticatedUser,
    file: Buffer | undefined,
    simulation: boolean,
  ): Promise<ImportReportDto> {
    if (file === undefined) {
      throw new BadRequestException(
        'Aucun fichier reçu : joignez un fichier CSV ou Excel (.xlsx).',
      );
    }
    const rows = await this.read(file);
    const codes = rows.flatMap((row) =>
      row.values.codeBarres ? [row.values.codeBarres] : [],
    );
    const [units, categories, usedBarcodes] = await Promise.all([
      this.repository.listUnits(current.boutiqueId),
      this.repository.listCategories(current.boutiqueId),
      this.repository.findUsedBarcodes(current.boutiqueId, codes),
    ]);
    const { valid, errors } = validateRows(rows, {
      units,
      categories,
      usedBarcodes,
    });

    let importes = 0;
    if (!simulation && valid.length > 0) {
      try {
        importes = await this.repository.createMany(
          current.boutiqueId,
          current.userId,
          valid.map((row) => row.product),
        );
      } catch (error) {
        if (error instanceof ImportConflictError) {
          throw new ConflictException(
            "Un code-barres vient d'être pris par un autre produit. Rien n'a été enregistré : recommencez l'import.",
          );
        }
        throw error;
      }
    }
    return {
      simulation,
      lignes: rows.length,
      valides: valid.length,
      importes,
      erreurs: errors,
    };
  }

  private async read(file: Buffer) {
    try {
      return await parseImportFile(file);
    } catch (error) {
      if (error instanceof ImportFileError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
