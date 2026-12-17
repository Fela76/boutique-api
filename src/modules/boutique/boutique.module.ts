import { Module } from '@nestjs/common';
import { BoutiqueController } from './boutique.controller';
import { BoutiqueService } from './boutique.service';
import { BOUTIQUE_REPOSITORY } from './repositories/boutique-repository.interface';
import { PrismaBoutiqueRepository } from './repositories/prisma-boutique.repository';

@Module({
  controllers: [BoutiqueController],
  exports: [BoutiqueService],
  providers: [
    BoutiqueService,
    { provide: BOUTIQUE_REPOSITORY, useClass: PrismaBoutiqueRepository },
  ],
})
export class BoutiqueModule {}
