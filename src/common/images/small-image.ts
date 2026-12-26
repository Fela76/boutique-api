import { HttpStatus } from '@nestjs/common';
import { AppException } from '../errors/app-exception';
import { ErrorCode } from '../errors/error-code';
import { sniffImage } from '../validation/image';
import { isDataImage, type IImageStorage } from './image-storage';

const FORMAT = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

/** Poids maximum envoyé par le navigateur (il compresse déjà à 150 Ko). */
export const SMALL_IMAGE_MAX_KO = 200;
/** Sans service d'images, l'image reste en base : on n'accepte qu'une petite. */
export const SMALL_IMAGE_LOCAL_MAX_KO = 40;

function tooLarge(maxKo: number): AppException {
  return new AppException({
    code: ErrorCode.IMAGE_TOO_LARGE,
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: `Image trop lourde : ${String(maxKo)} Ko au maximum.`,
    details: { maxKo },
  });
}

/** Poids réel en Ko d'une image « data: » en base 64. */
export function dataImageKo(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.ceil((base64.length * 3) / 4 / 1024);
}

/**
 * Garde une petite image (logo, photo de profil) : jpg, png ou webp, 200 Ko au plus. Le service
 * d'images (Cloudinary) rend une adresse ; sans lui l'image reste en base et ne doit pas
 * dépasser 40 Ko.
 */
export async function storeSmallImage(
  storage: IImageStorage,
  value: string,
): Promise<string> {
  const match = FORMAT.exec(value);
  // Le type annoncé ne suffit pas : les premiers octets doivent être ceux d'un jpg, d'un png ou d'un webp.
  const real =
    match?.[2] === undefined
      ? null
      : sniffImage(Buffer.from(match[2], 'base64'));
  if (!isDataImage(value) || match === null || real !== `image/${match[1]}`) {
    throw new AppException({
      code: ErrorCode.IMAGE_INVALID,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      message: 'L’image doit être au format jpg, png ou webp.',
    });
  }
  if (dataImageKo(value) > SMALL_IMAGE_MAX_KO) {
    throw tooLarge(SMALL_IMAGE_MAX_KO);
  }
  const stored = await storage.store(value);
  if (isDataImage(stored) && dataImageKo(stored) > SMALL_IMAGE_LOCAL_MAX_KO) {
    throw tooLarge(SMALL_IMAGE_LOCAL_MAX_KO);
  }
  return stored;
}
