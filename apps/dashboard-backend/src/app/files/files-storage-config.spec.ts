import { ForbiddenException, Logger } from '@nestjs/common';
import { FilesService } from './files.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/** The R2 settings are only needed to sign upload/download URLs, never to list or read files. */
describe('FilesService without R2 configuration', () => {
  const file = {
    id: 'f-1',
    name: 'a.pdf',
    storageKey: 'k',
    ownerId: 'u-1',
    sharesUsers: [],
    sharesSchools: [],
    sharesClassGroups: [],
    sharesCourses: [],
  };

  function build() {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'u-1', student: null, teacher: null }) },
      course: { findFirst: jest.fn().mockResolvedValue({ id: 'c-1' }) },
      file: {
        findFirst: jest.fn().mockResolvedValue(file),
        findMany: jest.fn().mockResolvedValue([file]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const config = { get: jest.fn().mockReturnValue(undefined) };
    const request = { user: { userId: 'u-1', organizationId: 'org-1' } };
    return new FilesService(prisma as never, config as never, request as never);
  }

  it('lists accessible files', async () => {
    const result = await build().findAccessible({ page: 1, pageSize: 10, skip: 0 } as never);

    expect(result.data).toHaveLength(1);
  });

  it('reads a single file', async () => {
    await expect(build().findOne('f-1')).resolves.toMatchObject({ id: 'f-1', access: 'EDIT' });
  });

  it('still refuses to sign a download URL, and logs the missing setting', async () => {
    const log = jest.spyOn(Logger, 'error').mockImplementation(() => undefined);

    await expect(build().createDownloadUrl({ fileId: 'f-1' })).rejects.toThrow(
      new ForbiddenException('El almacenamiento de archivos no está configurado'),
    );
    expect(log).toHaveBeenCalledWith('Missing configuration: CLOUDFLARE_R2_ENDPOINT', 'FilesService');
    log.mockRestore();
  });

  it('still refuses to sign an upload URL', async () => {
    await expect(
      build().createUploadUrl({ courseId: 'c-1', fileName: 'a.pdf', mimeType: 'application/pdf' } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
