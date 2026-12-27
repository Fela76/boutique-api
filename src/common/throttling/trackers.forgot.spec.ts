import { forgotAccountTracker } from './trackers';

describe('forgotAccountTracker', () => {
  it('compte la même personne quelle que soit la façon d’écrire son identifiant', () => {
    const key = (identifiant: string) =>
      forgotAccountTracker({ body: { identifiant } });
    expect(key('622 00 01 11')).toBe(key('622000111'));
    expect(key('+224622000111')).toBe(key('622000111'));
    expect(key(' Patron@Exemple.COM ')).toBe(key('patron@exemple.com'));
    expect(key('622000111')).not.toBe(key('622000222'));
  });
});
