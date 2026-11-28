import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../../types/auth';
import { CategoriesService } from './categories.service';
import {
  CategoryResponseDto,
  CreateCategoryDto,
  UpdateCategoryDto,
} from './dto/category.dto';

@ApiTags('categories')
@ApiBearerAuth()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequirePermission('categories.read')
  @ApiOkResponse({
    type: CategoryResponseDto,
    isArray: true,
    description:
      'Toutes les catégories, actives ou non, triées par nom, avec leur nombre de produits.',
  })
  list(@CurrentUser() user: AuthenticatedUser): Promise<CategoryResponseDto[]> {
    return this.categories.list(user);
  }

  @Post()
  @RequirePermission('categories.write')
  @ApiCreatedResponse({ type: CategoryResponseDto })
  @ApiConflictResponse({
    description: 'NAME_ALREADY_USED : ce nom existe déjà.',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
  ): Promise<CategoryResponseDto> {
    return this.categories.create(user, dto);
  }

  @Patch(':id')
  @RequirePermission('categories.write')
  @ApiOkResponse({ type: CategoryResponseDto })
  @ApiConflictResponse({
    description: 'NAME_ALREADY_USED : ce nom existe déjà.',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    return this.categories.update(user, id, dto);
  }
}
