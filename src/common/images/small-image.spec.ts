import { AppException } from '../errors/app-exception';
import { ErrorCode } from '../errors/error-code';
import type { IImageStorage } from './image-storage';
import { dataImageKo, storeSmallImage } from './small-image';

const png = (ko: number): string =>
  `data:image/png;base64,iVBORw0KGgoA${'A'.repeat(Math.ceil((ko * 1024 * 4) / 3) - 12)}`;

class FakeStorage implements IImageStorage {
  constructor(private readonly result: string | null) {}
  store(dataUrl: string): Promise<string> {
    return Promise.resolve(this.result ?? dataUrl);
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof AppException ? error.code : 'AUTRE';
  }
}

describe('storeSmallImage', () => {
  it('mesure le poids réel d’une image en base 64', () => {
    expect(dataImageKo(png(30))).toBe(30);
  });

  it('refuse un fichier qui n’est pas jpg, png ou webp', async () => {
    const storage = new FakeStorage(null);
    expect(
      await codeOf(storeSmallImage(storage, 'data:image/gif;base64,AAAA')),
    ).toBe(ErrorCode.IMAGE_INVALID);
    expect(await codeOf(storeSmallImage(storage, 'bonjour'))).toBe(
      ErrorCode.IMAGE_INVALID,
    );
  });

  it('refuse plus de 200 Ko', async () => {
    expect(
      await codeOf(
        storeSmallImage(new FakeStorage('https://x/y.png'), png(250)),
      ),
    ).toBe(ErrorCode.IMAGE_TOO_LARGE);
  });

  it('avec le service d’images, accepte 150 Ko et garde l’adresse rendue', async () => {
    expect(
      await storeSmallImage(new FakeStorage('https://x/y.png'), png(150)),
    ).toBe('https://x/y.png');
  });

  it('sans service d’images, refuse plus de 40 Ko et accepte une petite image', async () => {
    const storage = new FakeStorage(null);
    expect(await codeOf(storeSmallImage(storage, png(100)))).toBe(
      ErrorCode.IMAGE_TOO_LARGE,
    );
    const small = png(20);
    expect(await storeSmallImage(storage, small)).toBe(small);
  });
});
