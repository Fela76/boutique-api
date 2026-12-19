import { diffBoutique } from './boutique-audit';

const current = {
  nom: 'Chez Mariam',
  slogan: null,
  logoUrl: 'https://img.example/a.png',
  moyensPaiement: ['ESPECES', 'ORANGE_MONEY'],
  recuLargeurMm: 80,
};

describe('diffBoutique', () => {
  it('ne garde que les champs qui changent, avec l’ancienne et la nouvelle valeur', () => {
    const diff = diffBoutique(current, {
      nom: 'Chez Mariam',
      slogan: 'Tout pour la maison',
      recuLargeurMm: 58,
    });
    expect(diff).toEqual({
      avant: { slogan: null, recuLargeurMm: 80 },
      apres: { slogan: 'Tout pour la maison', recuLargeurMm: 58 },
    });
  });

  it('ne dit rien quand rien ne change (liste dans un autre ordre comprise)', () => {
    expect(
      diffBoutique(current, {
        nom: 'Chez Mariam',
        moyensPaiement: ['ORANGE_MONEY', 'ESPECES'],
      }),
    ).toBeNull();
  });

  it('n’écrit jamais une image entière dans le journal', () => {
    const diff = diffBoutique(current, {
      logoUrl: 'data:image/png;base64,AAAA',
    });
    expect(diff?.apres).toEqual({ logoUrl: '(image)' });
    expect(diff?.avant).toEqual({ logoUrl: 'https://img.example/a.png' });
  });

  it('un logo retiré apparaît comme null', () => {
    expect(diffBoutique(current, { logoUrl: null })?.apres).toEqual({
      logoUrl: null,
    });
  });
});
