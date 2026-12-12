import { appendPreset, changeText, duplicateRows, SIZE_PRESETS, SizeRow, sizesPayload, stockChange } from './store-product-sizes';

/** STO-001-S14: presets that append, the duplicate check and the save payload of the size rows. */
describe('store product sizes (STO-001-S14)', () => {
  const row = (key: number, label: string, over: Partial<SizeRow> = {}): SizeRow => ({
    key,
    label,
    loaded: 0,
    stock: 0,
    ...over,
  });
  const uniforme = SIZE_PRESETS.find((p) => p.id === 'uniforme')!;

  it('the uniform preset adds 4 to 16 and keeps the existing M once', () => {
    const rows = appendPreset([row(1, 'M', { id: 'v1', loaded: 3, stock: 3 })], ['M', ...uniforme.sizes], 10);
    expect(rows.map((r) => r.label)).toEqual(['M', '4', '6', '8', '10', '12', '14', '16']);
    expect(rows[0]).toMatchObject({ id: 'v1', stock: 3 });
    expect(rows.slice(1).every((r) => r.stock === 0 && !r.id)).toBe(true);
    expect(rows.slice(1).map((r) => r.key)).toEqual([10, 11, 12, 13, 14, 15, 16]);
  });

  it('a preset never duplicates a size, ignoring case and spaces', () => {
    const rows = appendPreset([row(1, ' s '), row(2, 'xl')], ['S', 'M', 'L', 'XL'], 5);
    expect(rows.map((r) => r.label)).toEqual([' s ', 'xl', 'M', 'L']);
    expect(appendPreset(rows, ['S', 'M', 'L', 'XL'], 9)).toHaveLength(4);
  });

  it('flags the rows that repeat an earlier label, and not the first one or the blanks', () => {
    const rows = [row(1, 'M'), row(2, ' m'), row(3, ''), row(4, ''), row(5, 'L')];
    expect([...duplicateRows(rows)]).toEqual([2]);
  });

  it('shows the change of an existing size, not of a new one', () => {
    expect(stockChange(row(1, 'M', { id: 'v1', loaded: 3, stock: 6 }))).toBe(3);
    expect(stockChange(row(2, 'L', { stock: 4 }))).toBeNull();
    expect(changeText(3)).toBe('+3');
    expect(changeText(-2)).toBe('−2');
  });

  it('sends a delta for an existing size and the starting stock for a new one, in order', () => {
    expect(sizesPayload([row(1, 'XL', { stock: 2 }), row(2, ' M ', { id: 'v1', loaded: 3, stock: 5 })])).toEqual([
      { label: 'XL', sortOrder: 0, stock: 2 },
      { id: 'v1', label: 'M', sortOrder: 1, stockDelta: 2 },
    ]);
  });
});
