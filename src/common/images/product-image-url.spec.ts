import {
  decodeDataImage,
  isServedProductImage,
  productImageUrl,
} from './product-image-url';

const PHOTO = `data:image/webp;base64,${'QUJD'.repeat(5000)}`;
const ID = '11111111-1111-4111-8111-111111111111';

describe('productImageUrl', () => {
  it('ne rend rien sans photo', () => {
    expect(productImageUrl(ID, null)).toBeNull();
    expect(productImageUrl(ID, undefined)).toBeNull();
  });

  it('laisse passer une adresse (Cloudinary) ou un chemin du web', () => {
    expect(productImageUrl(ID, 'https://res.cloudinary.com/x/a.webp')).toBe(
      'https://res.cloudinary.com/x/a.webp',
    );
    expect(productImageUrl(ID, '/demo/produits/riz.svg')).toBe(
      '/demo/produits/riz.svg',
    );
  });

  it('remplace une photo gardée en base par une adresse courte et versionnée', () => {
    const url = productImageUrl(ID, PHOTO);
    expect(url).toMatch(
      new RegExp(`^/api/products/${ID}/image\\?v=[a-z0-9]+$`),
    );
    expect(url?.length).toBeLessThan(100);
  });

  it('change de version quand la photo change, pas sinon', () => {
    const other = `data:image/webp;base64,${'WFla'.repeat(5000)}`;
    expect(productImageUrl(ID, PHOTO)).toBe(productImageUrl(ID, PHOTO));
    expect(productImageUrl(ID, PHOTO)).not.toBe(productImageUrl(ID, other));
  });

  it('reconnaît son adresse quand le formulaire la renvoie', () => {
    expect(isServedProductImage(productImageUrl(ID, PHOTO))).toBe(true);
    expect(isServedProductImage('https://x/y.png')).toBe(false);
    expect(isServedProductImage(null)).toBe(false);
  });

  it('relit les octets d’une photo', () => {
    const d = decodeDataImage('data:image/png;base64,QUJD');
    expect(d?.mime).toBe('image/png');
    expect(d?.bytes.toString()).toBe('ABC');
    expect(decodeDataImage('pas une image')).toBeNull();
  });
});
