import { croppedPhotoType, PHOTO_ERROR, PHOTO_MAX_BYTES, photoFileError, photoUrl } from './profile-photo';

describe('profile photo helpers', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s up to 5 MB', (type) => {
    expect(photoFileError({ type, size: 1000 })).toBeNull();
    expect(photoFileError({ type, size: PHOTO_MAX_BYTES })).toBeNull();
  });

  it.each([
    ['a GIF', { type: 'image/gif', size: 1000 }],
    ['a PDF', { type: 'application/pdf', size: 1000 }],
    ['an empty file', { type: 'image/png', size: 0 }],
    ['more than 5 MB', { type: 'image/png', size: PHOTO_MAX_BYTES + 1 }],
  ])('refuses %s with the photo message', (_what, file) => {
    expect(photoFileError(file)).toBe(PHOTO_ERROR);
  });

  it('declares the cropped blob type, falling back to PNG', () => {
    expect(croppedPhotoType({ type: 'image/webp' })).toBe('image/webp');
    expect(croppedPhotoType({ type: '' })).toBe('image/png');
    expect(croppedPhotoType({ type: 'image/bmp' })).toBe('image/png');
  });

  it('builds the photo endpoint', () => {
    expect(photoUrl('students', 'abc')).toBe('/api/v1/students/abc/photo');
    expect(photoUrl('teachers', 'T1')).toBe('/api/v1/teachers/T1/photo');
  });
});
