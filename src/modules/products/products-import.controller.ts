import {
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { ImportQueryDto, ImportReportDto } from './dto/import.dto';
import { IMPORT_MAX_BYTES } from './import/import-parser';
import { importTemplateCsv } from './import/import-template';
import { ProductsImportService } from './products-import.service';

@ApiTags('products')
@ApiBearerAuth()
@Controller('products/import')
export class ProductsImportController {
  constructor(private readonly imports: ProductsImportService) {}

  @Get('template')
  @RequirePermission('products.write')
  @ApiOperation({ summary: 'Modèle de fichier d’import (CSV)' })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description:
      'Un CSV UTF-8 (séparateur « ; ») avec les titres des colonnes et deux lignes d’exemple.',
    schema: { type: 'string', format: 'binary' },
  })
  template(): StreamableFile {
    return new StreamableFile(Buffer.from(importTemplateCsv(), 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="modele-import-produits.csv"',
    });
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('products.write')
  @ApiOperation({
    summary: 'Importer des produits depuis un fichier CSV ou Excel',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fichier'],
      properties: {
        fichier: {
          type: 'string',
          format: 'binary',
          description: 'CSV ou .xlsx, 2 Mo et 2 000 lignes au plus.',
        },
      },
    },
  })
  @ApiOkResponse({ type: ImportReportDto })
  @ApiBadRequestResponse({
    description:
      'Fichier absent, illisible, trop gros, ou colonne obligatoire manquante. Les erreurs de ligne ne sont pas des erreurs HTTP : elles sont dans le rapport.',
  })
  @ApiConflictResponse({
    description:
      'Un code-barres a été pris pendant l’import : rien n’est enregistré.',
  })
  @UseInterceptors(
    FileInterceptor('fichier', { limits: { fileSize: IMPORT_MAX_BYTES } }),
  )
  import(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query() query: ImportQueryDto,
  ): Promise<ImportReportDto> {
    return this.imports.run(user, file?.buffer, query.simulation);
  }
}
