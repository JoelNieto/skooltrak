import { apiError, errorText } from '@/auth/errors';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STORAGE_UNAVAILABLE, SubmissionFileStorage } from './submission-file-storage';

describe('SubmissionFileStorage without storage settings', () => {
  it('answers 503 with a text both languages have', async () => {
    const storage = new SubmissionFileStorage({ get: () => undefined } as unknown as ConfigService);

    await expect(storage.downloadUrl('key', 'name.pdf')).rejects.toEqual(
      new ServiceUnavailableException(apiError('courses.storageUnavailable')),
    );
    expect(STORAGE_UNAVAILABLE).toBe('El almacenamiento de archivos no está configurado');
    expect(errorText('courses.storageUnavailable', undefined, 'en')).toBe('File storage isn’t set up');
  });
});
