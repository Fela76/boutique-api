import { Module } from '@nestjs/common';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { CUSTOMERS_REPOSITORY } from './repositories/customers-repository.interface';
import { PrismaCustomersRepository } from './repositories/prisma-customers.repository';

/**
 * Clients et dettes (V-04). Stories CLI-01 à CLI-04 ; RG-08, RG-19.
 * La dette d'un client est calculée : restes dus de ses ventes validées moins ses remboursements.
 */
@Module({
  controllers: [CustomersController],
  exports: [CustomersService],
  providers: [
    CustomersService,
    { provide: CUSTOMERS_REPOSITORY, useClass: PrismaCustomersRepository },
  ],
})
export class CustomersModule {}
