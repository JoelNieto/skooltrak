import { hiddenSectionsMessage } from './hidden-sections';

describe('hiddenSectionsMessage', () => {
  it('is empty when nothing is hidden', () => {
    expect(hiddenSectionsMessage(0)).toBe('');
    expect(hiddenSectionsMessage(-1)).toBe('');
  });

  it('is singular for one and plural for more', () => {
    expect(hiddenSectionsMessage(1)).toBe('1 dato no se muestra a tu rol.');
    expect(hiddenSectionsMessage(2)).toBe('2 datos no se muestran a tu rol.');
  });
});
