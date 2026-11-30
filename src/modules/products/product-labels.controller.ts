import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { LabelsQueryDto } from './dto/labels.dto';
import { ProductLabelsService } from './product-labels.service';

@ApiTags('products')
@ApiBearerAuth()
@Controller('products/:id/labels')
export class ProductLabelsController {
  constructor(private readonly labels: ProductLabelsService) {}

  @Get()
  @RequirePermission('products.write')
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description:
      'PDF A4 : des étiquettes de 70 × 37 mm (nom, prix, code-barres), 24 par page, à imprimer à 100 %.',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiNotFoundResponse({
    description: 'Produit ou conditionnement introuvable.',
  })
  @ApiUnprocessableEntityResponse({
    description:
      'Pas de code-barres à imprimer : générer d’abord un code interne.',
  })
  async labelsPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: LabelsQueryDto,
  ): Promise<StreamableFile> {
    const { pdf, filename } = await this.labels.generate(user, id, query);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="${filename}"`,
    });
  }
}
