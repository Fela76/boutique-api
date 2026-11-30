import { A4, LABELS_PER_PAGE, labelBoxes, pageCount } from './label-layout';

describe('labelBoxes', () => {
  it('place 24 étiquettes par page : 3 colonnes × 8 lignes', () => {
    expect(LABELS_PER_PAGE).toBe(24);
    const boxes = labelBoxes(24);

    expect(boxes).toHaveLength(24);
    expect(new Set(boxes.map((box) => box.page))).toEqual(new Set([0]));
    expect(new Set(boxes.map((box) => Math.round(box.x))).size).toBe(3);
    expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(8);
  });

  it('remplit ligne par ligne, de gauche à droite', () => {
    const [first, second, third, fourth] = labelBoxes(4);

    expect(first).toMatchObject({ x: 0, y: 0, page: 0 });
    expect(second?.x).toBeGreaterThan(first?.x ?? 0);
    expect(third?.x).toBeGreaterThan(second?.x ?? 0);
    expect(fourth).toMatchObject({ x: 0, page: 0 });
    expect(fourth?.y).toBeGreaterThan(0);
  });

  it('passe à la page suivante après 24 étiquettes, en repartant du coin', () => {
    const boxes = labelBoxes(25);

    expect(boxes[23]?.page).toBe(0);
    expect(boxes[24]).toMatchObject({ page: 1, x: 0, y: 0 });
  });

  it('reste dans la page, sans chevauchement', () => {
    const boxes = labelBoxes(48);

    for (const box of boxes) {
      expect(box.x + box.width).toBeLessThanOrEqual(A4.width + 0.001);
      expect(box.y + box.height).toBeLessThanOrEqual(A4.height + 0.001);
    }
    const keys = boxes.map(
      (b) => `${b.page}/${Math.round(b.x)}/${Math.round(b.y)}`,
    );
    expect(new Set(keys).size).toBe(48);
  });

  it('une étiquette fait environ 70 × 37 mm', () => {
    const [box] = labelBoxes(1);
    const mm = (points: number) => (points / 72) * 25.4;

    expect(mm(box?.width ?? 0)).toBeCloseTo(70, 0);
    expect(mm(box?.height ?? 0)).toBeCloseTo(37.1, 0);
  });
});

describe('pageCount', () => {
  it('arrondit au-dessus, au moins une page', () => {
    expect(pageCount(1)).toBe(1);
    expect(pageCount(24)).toBe(1);
    expect(pageCount(25)).toBe(2);
    expect(pageCount(240)).toBe(10);
  });
});
