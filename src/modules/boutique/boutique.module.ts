import { Module } from '@nestjs/common';
import { ImagesModule } from '../../common/images/images.module';
import { BoutiqueController } from './boutique.controller';
import { BoutiqueService } from './boutique.service';
import { BOUTIQUE_REPOSITORY } from './repositories/boutique-repository.interface';
import { PrismaBoutiqueRepository } from './repositories/prisma-boutique.repository';

@Module({
  imports: [ImagesModule],
  controllers: [BoutiqueController],
  exports: [BoutiqueService],
  providers: [
    BoutiqueService,
    { provide: BOUTIQUE_REPOSITORY, useClass: PrismaBoutiqueRepository },
  ],
})
export class BoutiqueModule {}
