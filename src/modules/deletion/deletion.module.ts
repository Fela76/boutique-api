import { Module } from '@nestjs/common';
import { DeletionController } from './deletion.controller';
import { DeletionService } from './deletion.service';
import { DELETION_REPOSITORY } from './repositories/deletion-repository.interface';
import { PrismaDeletionRepository } from './repositories/prisma-deletion.repository';

/** Suppression, par l'admin, des fiches sans historique (les autres se désactivent). */
@Module({
  controllers: [DeletionController],
  providers: [
    DeletionService,
    { provide: DELETION_REPOSITORY, useClass: PrismaDeletionRepository },
  ],
})
export class DeletionModule {}
