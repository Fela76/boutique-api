import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { DeletionService } from './deletion.service';
import type { DeletableKind } from './repositories/deletion-repository.interface';

const CONFLICT =
  'CANNOT_DELETE_HAS_HISTORY : la fiche a un historique (ventes, achats, stock…) ; la désactiver à la place. `details.blockers` liste ce qui l’en empêche.';

/**
 * `DELETE` d'une fiche sans historique : catégorie, client, fournisseur, produit, dépense,
 * catégorie de dépenses, utilisateur, appareil. Réservé à l'admin (`records.delete`).
 */
@ApiTags('suppressions')
@ApiBearerAuth()
@Controller()
export class DeletionController {
  constructor(private readonly deletion: DeletionService) {}

  private run(
    user: AuthenticatedUser,
    kind: DeletableKind,
    id: string,
  ): Promise<void> {
    return this.deletion.remove(user, kind, id);
  }

  @Delete('categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Catégorie supprimée.' })
  @ApiConflictResponse({ description: CONFLICT })
  category(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'category', id);
  }

  @Delete('customers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Client supprimé.' })
  @ApiConflictResponse({ description: CONFLICT })
  customer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'customer', id);
  }

  @Delete('suppliers/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Fournisseur supprimé.' })
  @ApiConflictResponse({ description: CONFLICT })
  supplier(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'supplier', id);
  }

  @Delete('products/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Produit supprimé.' })
  @ApiConflictResponse({ description: CONFLICT })
  product(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'product', id);
  }

  @Delete('expenses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Dépense supprimée.' })
  expense(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'expense', id);
  }

  @Delete('expense-categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Catégorie de dépenses supprimée.' })
  @ApiConflictResponse({ description: CONFLICT })
  expenseCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'expenseCategory', id);
  }

  @Delete('purchases/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Achat supprimé.' })
  @ApiConflictResponse({ description: CONFLICT })
  purchase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'purchase', id);
  }

  @Delete('devices/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Appareil supprimé.' })
  @ApiConflictResponse({
    description:
      CONFLICT +
      " Un appareil qui a déjà vendu ou envoyé des opérations se retire à la place ; on ne supprime pas l'appareil en cours d'utilisation.",
  })
  device(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(user, 'device', id);
  }

  @Delete('users/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('records.delete')
  @ApiNoContentResponse({ description: 'Utilisateur supprimé.' })
  @ApiConflictResponse({ description: CONFLICT })
  user(
    @CurrentUser() current: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.run(current, 'user', id);
  }
}
