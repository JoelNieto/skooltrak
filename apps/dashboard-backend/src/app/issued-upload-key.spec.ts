import { isIssuedKey, TIMESTAMPED_NAME, timestampedKey } from './issued-upload-key';

const prefix = 'assignments/a-1/st-1/';
const name = '2026-11-16T14-00-00-000Z-a.pdf';

describe('isIssuedKey', () => {
  it('accepts one file name, as the builder writes it, under the prefix', () => {
    expect(isIssuedKey(prefix, TIMESTAMPED_NAME, `${prefix}${name}`)).toBe(true);
  });

  it.each(['informe final (v2).pdf', 'a..b.pdf', 'a.(.)b.pdf', '../a.pdf', 'año.pdf', '日本', ''])(
    'accepts the key built for the file name %j',
    (fileName) => {
      expect(isIssuedKey(prefix, TIMESTAMPED_NAME, timestampedKey(prefix, fileName))).toBe(true);
    },
  );

  it.each([
    ['empty', ''],
    ['only the prefix', prefix],
    ['a name without its timestamp', `${prefix}a.pdf`],
    ['another prefix', `assignments/a-1/st-2/${name}`],
    ['another area', `student-health/o/st-1/${name}`],
    ['an extra segment', `${prefix}more/${name}`],
    ['two dots', `${prefix}2026-11-16T14-00-00-000Z-a..pdf`],
    ['a parent segment', `${prefix}../st-2/${name}`],
    ['a control character', `${prefix}${name}\n`],
    ['a space', `${prefix}2026-11-16T14-00-00-000Z-a b.pdf`],
    ['nothing', undefined],
    ['null', null],
    ['a number', 7],
    ['a list', [`${prefix}${name}`]],
    ['an object', { startsWith: () => true }],
  ])('refuses %s', (_label, key) => {
    expect(isIssuedKey(prefix, TIMESTAMPED_NAME, key)).toBe(false);
  });
});
