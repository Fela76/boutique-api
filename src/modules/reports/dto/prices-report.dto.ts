import { ApiProperty } from '@nestjs/swagger';

export class PracticedPriceDto {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  nom!: string;

  @ApiProperty({ example: 'Carton de 24', description: 'Pièce, carton…' })
  libelle!: string;

  @ApiProperty({ format: 'uuid' })
  vendeurId!: string;

  @ApiProperty()
  vendeur!: string;

  @ApiProperty({
    enum: ['DETAIL', 'GROS'],
    nullable: true,
    type: String,
    description: 'Tarif des ventes de cette ligne. `null` : non classé.',
  })
  tarif!: 'DETAIL' | 'GROS' | null;

  @ApiProperty({ description: 'Quantité vendue, dans l’unité du libellé.' })
  quantite!: number;

  @ApiProperty({ description: 'Prix moyen d’une unité, GNF, avant remise.' })
  prixMoyen!: number;

  @ApiProperty({ description: 'Le prix le plus bas pratiqué, GNF par unité.' })
  prixBas!: number;

  @ApiProperty({ description: 'Le prix le plus haut pratiqué, GNF par unité.' })
  prixHaut!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Écart moyen au prix affiché, GNF par unité (négatif : vendu moins cher). `null` : aucune de ces ventes n’avait de prix affiché.',
  })
  ecartMoyen!: number | null;
}

export class PricesReportDto {
  @ApiProperty({ type: PracticedPriceDto, isArray: true })
  lignes!: PracticedPriceDto[];
}
