import type { Boutique, Role } from '@prisma/client';
import type { BoutiqueResponseDto } from './dto/boutique.dto';

/** Les largeurs de ticket que le web sait imprimer ; toute autre valeur retombe sur 80 mm. */
function widthOf(boutique: Boutique): number {
  return boutique.recuLargeurMm === 58 ? 58 : 80;
}

/**
 * Ce que la boutique montre à chacun. L'admin reçoit tout. Le vendeur reçoit ce qui sert à vendre
 * et à imprimer le reçu : pas l'e-mail, et RCCM/NIF seulement si le reçu les affiche.
 */
export function toBoutiqueResponse(
  boutique: Boutique,
  role: Role,
): BoutiqueResponseDto {
  const admin = role === 'ADMIN';
  const legal = admin || boutique.recuAfficheLegal;
  return {
    id: boutique.id,
    nom: boutique.nom,
    profil: boutique.profil,
    slogan: boutique.slogan,
    adresse: boutique.adresse,
    quartier: boutique.quartier,
    ville: boutique.ville,
    telephone: boutique.telephone,
    telephone2: boutique.telephone2,
    whatsapp: boutique.whatsapp,
    email: admin ? boutique.email : null,
    rccm: legal ? boutique.rccm : null,
    nif: legal ? boutique.nif : null,
    logoUrl: boutique.logoUrl,
    plafondRemisePct: boutique.plafondRemisePct,
    recuAfficheLogo: boutique.recuAfficheLogo,
    recuAfficheAdresse: boutique.recuAfficheAdresse,
    recuAfficheTelephones: boutique.recuAfficheTelephones,
    recuAfficheLegal: boutique.recuAfficheLegal,
    recuAfficheQr: boutique.recuAfficheQr,
    recuLargeurMm: widthOf(boutique),
    messageRecu: boutique.messageRecu,
    moyensPaiement: boutique.moyensPaiement,
    numeroMarchand: boutique.numeroMarchand,
  };
}
