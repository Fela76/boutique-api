import { PaginatedResult } from '../pagination/paginated-result';
import { wrap } from './response.interceptor';

describe('ResponseInterceptor (wrap)', () => {
  it('enveloppe un objet simple', () => {
    expect(wrap({ id: 'a' })).toEqual({
      success: true,
      data: { id: 'a' },
      meta: {},
    });
  });

  it('remplace undefined par null', () => {
    expect(wrap(undefined)).toEqual({ success: true, data: null, meta: {} });
  });

  it('met la pagination dans meta', () => {
    const page = new PaginatedResult({
      items: [1, 2],
      total: 45,
      page: 2,
      limit: 20,
    });
    expect(wrap(page)).toEqual({
      success: true,
      data: [1, 2],
      meta: { page: 2, limit: 20, total: 45, totalPages: 3 },
    });
  });

  it("n'enveloppe pas deux fois", () => {
    const deja = { success: true as const, data: 1, meta: {} };
    expect(wrap(deja)).toBe(deja);
  });
});
