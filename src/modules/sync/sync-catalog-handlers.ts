import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isAppException } from '../../common/errors/app-exception';
import { ErrorCode } from '../../common/errors/error-code';
import { normalizeName } from '../../common/text/normalize-name';
import type { AuthenticatedUser } from '../../types/auth';
import { CategoriesService } from '../categories/categories.service';
import {
  CreateCategoryDto,
  UpdateCategoryDto,
} from '../categories/dto/category.dto';
import { CustomersService } from '../customers/customers.service';
import { UpdateCustomerDto } from '../customers/dto/customer.dto';
import { ReplacePackagingsDto } from '../products/dto/packaging.dto';
import {
  CreateProductDto,
  UpdateProductDto,
} from '../products/dto/product.dto';
import { ProductPackagingsService } from '../products/product-packagings.service';
import { ProductsService } from '../products/products.service';
import {
  CreateSupplierDto,
  UpdateSupplierDto,
} from '../suppliers/dto/supplier.dto';
import { SuppliersService } from '../suppliers/suppliers.service';
import { CreateUnitDto } from '../units/dto/unit.dto';
import { UnitsService } from '../units/units.service';
import type { PushOperationDto } from './dto/sync.dto';
import { parse, doneAt, type Constructor } from './sync-parse';
import { describeConflicts, resolveChanges } from './sync-conflicts';
import {
  SYNC_REPOSITORY,
  type EditableKind,
  type ISyncRepository,
} from './repositories/sync-repository.interface';

export type CatalogOperationType =
  | 'product.create'
  | 'product.update'
  | 'product.packagings'
  | 'customer.update'
  | 'supplier.create'
  | 'supplier.update'
  | 'category.create'
  | 'category.update'
  | 'unit.create';

function hasCode(
  error: unknown,
  code: (typeof ErrorCode)[keyof typeof ErrorCode],
): boolean {
  return isAppException(error) && error.code === code;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? { ...(value as Record<string, unknown>) }
    : {};
}

/**
 * Produits, clients, fournisseurs, catégories et unités créés ou modifiés sans Internet
 * (étape 4). Le travail est déjà fait sur l'appareil, et des ventes peuvent en dépendre :
 * ce qui gêne (code-barres pris entre-temps, nom déjà là, fiche changée ailleurs) est
 * contourné et signalé plutôt que refusé.
 */
@Injectable()
export class SyncCatalogHandlers {
  constructor(
    @Inject(SYNC_REPOSITORY) private readonly repository: ISyncRepository,
    private readonly products: ProductsService,
    private readonly packagings: ProductPackagingsService,
    private readonly customers: CustomersService,
    private readonly suppliers: SuppliersService,
    private readonly categories: CategoriesService,
    private readonly units: UnitsService,
  ) {}

  async apply(
    user: AuthenticatedUser,
    op: PushOperationDto & { type: CatalogOperationType },
    now: Date,
  ): Promise<void> {
    switch (op.type) {
      case 'product.create':
        return this.createProduct(user, op);
      case 'product.update':
        return this.updateProduct(user, op, now);
      case 'product.packagings':
        return this.replacePackagings(user, op);
      case 'customer.update': {
        const dto = await this.resolve(user, op, now, {
          kind: 'customer',
          cls: UpdateCustomerDto,
        });
        if (dto !== null) await this.customers.update(user, op.entityId, dto);
        return;
      }
      case 'supplier.create':
        await this.suppliers.create(
          user,
          await parse(CreateSupplierDto, { ...op.payload, id: op.entityId }),
        );
        return;
      case 'supplier.update': {
        const dto = await this.resolve(user, op, now, {
          kind: 'supplier',
          cls: UpdateSupplierDto,
        });
        if (dto !== null) await this.suppliers.update(user, op.entityId, dto);
        return;
      }
      case 'category.create':
        return this.createCategory(user, op);
      case 'category.update':
        return this.updateCategory(user, op, now);
      case 'unit.create':
        return this.createUnit(user, op);
    }
  }

  /**
   * Les changements à appliquer à une fiche, une fois départagés d'avec ce qu'un autre
   * appareil a fait. `null` : il ne reste rien à changer.
   */
  private async resolve<T extends object>(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
    target: { kind: EditableKind; cls: Constructor<T> },
    payload: Record<string, unknown> = op.payload,
  ): Promise<T | null> {
    const { avant, ...changes } = payload;
    const current = await this.repository.findEditable(
      user.boutiqueId,
      target.kind,
      op.entityId,
    );
    if (current === null) {
      throw new BadRequestException('Cette fiche est introuvable.');
    }
    const resolution = resolveChanges(
      changes,
      record(avant),
      current.values,
      current.updatedAt.getTime() > doneAt(op, now).getTime(),
    );
    if (resolution.conflicts.length > 0) {
      await this.repository.addAnomaly(user.boutiqueId, {
        type: 'MODIFICATION_CONCURRENTE',
        entityType: target.kind,
        entityId: op.entityId,
        message: describeConflicts(
          String(current.values['nom'] ?? ''),
          resolution.conflicts,
        ),
      });
    }
    if (Object.keys(resolution.changes).length === 0) return null;
    return parse(target.cls, resolution.changes);
  }

  private async createProduct(
    user: AuthenticatedUser,
    op: PushOperationDto,
  ): Promise<void> {
    const dto = await parse(CreateProductDto, {
      ...op.payload,
      ...(await this.references(user, op.payload)),
      id: op.entityId,
    });
    try {
      await this.products.create(user, dto);
    } catch (error) {
      if (!hasCode(error, ErrorCode.BARCODE_ALREADY_USED)) throw error;
      await this.products.create(user, { ...dto, codeBarres: null });
      await this.barcodeTaken(user, op.entityId, dto.nom);
    }
  }

  private async updateProduct(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    const dto = await this.resolve(
      user,
      op,
      now,
      { kind: 'product', cls: UpdateProductDto },
      { ...op.payload, ...(await this.references(user, op.payload)) },
    );
    if (dto === null) return;
    try {
      await this.products.update(user, op.entityId, dto);
    } catch (error) {
      if (
        !hasCode(error, ErrorCode.BARCODE_ALREADY_USED) ||
        dto.codeBarres === undefined
      ) {
        throw error;
      }
      const { codeBarres: _taken, ...rest } = dto;
      const updated = await this.products.update(user, op.entityId, rest);
      await this.barcodeTaken(user, op.entityId, updated.nom);
    }
  }

  private async replacePackagings(
    user: AuthenticatedUser,
    op: PushOperationDto,
  ): Promise<void> {
    const dto = await parse(ReplacePackagingsDto, op.payload);
    try {
      await this.packagings.replace(user, op.entityId, dto);
    } catch (error) {
      if (!hasCode(error, ErrorCode.BARCODE_ALREADY_USED)) throw error;
      await this.packagings.replace(user, op.entityId, {
        conditionnements: dto.conditionnements.map((line) => ({
          ...line,
          codeBarres: null,
        })),
      });
      const product = await this.products.get(user, op.entityId);
      await this.barcodeTaken(user, op.entityId, product.nom);
    }
  }

  private async barcodeTaken(
    user: AuthenticatedUser,
    productId: string,
    nom: string,
  ): Promise<void> {
    await this.repository.addAnomaly(user.boutiqueId, {
      type: 'CODE_BARRES_EN_DOUBLE',
      entityType: 'product',
      entityId: productId,
      message: `Le code-barres donné à « ${nom} » est déjà celui d’un autre produit : il n’a pas été enregistré.`,
    });
  }

  /**
   * L'unité, la catégorie et le fournisseur cités par l'appareil. Une unité ou une catégorie
   * créée sans Internet peut avoir rejoint celle du même nom ; une catégorie ou un
   * fournisseur désactivé entre-temps est retiré de la fiche.
   */
  private async references(
    user: AuthenticatedUser,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    const { unitId, categoryId, supplierId } = payload;
    if (typeof unitId === 'string') {
      const units = await this.units.list(user);
      if (!units.some((unit) => unit.id === unitId)) {
        const twin = await this.twin(user, 'unit.create', unitId, units);
        if (twin !== null) out['unitId'] = twin;
      }
    }
    if (typeof categoryId === 'string') {
      const active = (await this.categories.list(user)).filter(
        (category) => category.actif,
      );
      if (!active.some((category) => category.id === categoryId)) {
        out['categoryId'] = await this.twin(
          user,
          'category.create',
          categoryId,
          active,
        );
      }
    }
    if (typeof supplierId === 'string') {
      const supplier = await this.repository.findEditable(
        user.boutiqueId,
        'supplier',
        supplierId,
      );
      if (supplier === null || supplier.values['actif'] !== true) {
        out['supplierId'] = null;
      }
    }
    return out;
  }

  /** Celle qui porte le nom que l'appareil avait donné à sa création. */
  private async twin(
    user: AuthenticatedUser,
    type: 'unit.create' | 'category.create',
    id: string,
    candidates: readonly { id: string; nom: string }[],
  ): Promise<string | null> {
    const nom = await this.repository.findCreatedName(
      user.boutiqueId,
      type,
      id,
    );
    if (nom === null) return null;
    const wanted = normalizeName(nom);
    return (
      candidates.find((item) => normalizeName(item.nom) === wanted)?.id ?? null
    );
  }

  private async createCategory(
    user: AuthenticatedUser,
    op: PushOperationDto,
  ): Promise<void> {
    const dto = await parse(CreateCategoryDto, {
      ...op.payload,
      id: op.entityId,
    });
    try {
      await this.categories.create(user, dto);
    } catch (error) {
      // Elle existe déjà sous ce nom : c'est elle. Les produits la retrouveront par `twin`.
      if (!hasCode(error, ErrorCode.NAME_ALREADY_USED)) throw error;
    }
  }

  private async updateCategory(
    user: AuthenticatedUser,
    op: PushOperationDto,
    now: Date,
  ): Promise<void> {
    const dto = await this.resolve(user, op, now, {
      kind: 'category',
      cls: UpdateCategoryDto,
    });
    if (dto === null) return;
    await this.categories.update(user, op.entityId, dto);
  }

  private async createUnit(
    user: AuthenticatedUser,
    op: PushOperationDto,
  ): Promise<void> {
    const dto = await parse(CreateUnitDto, { ...op.payload, id: op.entityId });
    try {
      await this.units.create(user, dto);
    } catch (error) {
      if (!hasCode(error, ErrorCode.NAME_ALREADY_USED)) throw error;
    }
  }
}
