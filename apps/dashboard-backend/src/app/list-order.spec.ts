import { listOrderBy, ListSorts } from './list-order';

type Order = Record<string, unknown>;
const SORTS: ListSorts<Order> = {
  name: (d) => [{ firstName: d }, { lastName: d }],
  createdAt: (d) => ({ createdAt: d }),
};
const FALLBACK = { orderBy: 'name', orderDirection: 'asc' as const };

describe('listOrderBy', () => {
  it('sorts by a known column and breaks ties by id', () => {
    expect(listOrderBy({ orderBy: 'createdAt', orderDirection: 'desc' }, SORTS, FALLBACK)).toEqual([
      { createdAt: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('spreads several-column sorts', () => {
    expect(listOrderBy({ orderBy: 'name', orderDirection: 'desc' }, SORTS, FALLBACK)).toEqual([
      { firstName: 'desc' },
      { lastName: 'desc' },
      { id: 'asc' },
    ]);
  });

  it('defaults the direction to ascending', () => {
    expect(listOrderBy({ orderBy: 'createdAt' }, SORTS, FALLBACK)[0]).toEqual({ createdAt: 'asc' });
  });

  it('falls back on unknown or missing columns, never trusting the client', () => {
    const fallback = [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }];
    expect(listOrderBy({ orderBy: 'password', orderDirection: 'desc' }, SORTS, FALLBACK)).toEqual(fallback);
    expect(listOrderBy({ orderBy: 'toString' }, SORTS, FALLBACK)).toEqual(fallback);
    expect(listOrderBy({}, SORTS, FALLBACK)).toEqual(fallback);
  });
});
