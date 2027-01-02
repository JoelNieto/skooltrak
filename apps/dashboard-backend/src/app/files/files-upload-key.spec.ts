import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { FilesService } from './files.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

const signed: { Key?: string }[] = [];
jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: async (_client: unknown, command: { input: { Key?: string } }) => {
    signed.push(command.input);
    return 'https://files.example/signed';
  },
}));

const NAME = '2026-11-16T14-00-00-000Z-a.pdf';

describe('FilesService: the key of an upload', () => {
  const stored = {
    id: 'f-1',
    name: 'a.pdf',
    // The shape of rows saved before keys named their uploader.
    storageKey: `courses/c-1/${NAME}`,
    ownerId: 'u-1',
    sharesUsers: [],
    sharesSchools: [],
    sharesClassGroups: [],
    sharesCourses: [],
  };

  function build() {
    const prisma = {
      user: { findUnique: jest.fn(async () => ({ id: 'u-1', student: null, teacher: null })) },
      course: {
        findFirst: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
          where.id === 'c-1' && where.organizationId === 'org-1' ? { id: 'c-1' } : null,
        ),
      },
      file: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'f-2', ...data })),
        findFirst: jest.fn(async () => stored),
        findMany: jest.fn(async () => [stored]),
        count: jest.fn(async () => 1),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) => Promise.all(queries)),
    };
    const config = { get: (key: string) => `test-${key}` };
    const request = { user: { userId: 'u-1', organizationId: 'org-1' } };
    const service = new FilesService(prisma as never, config as never, request as never);
    const create = (storageKey: unknown) =>
      service.create({ name: 'a.pdf', mimeType: 'application/pdf', size: 1, storageKey: storageKey as string });
    return { service, create, prisma };
  }

  it('issues a key naming the course and the caller, and saves it', async () => {
    const { service, create, prisma } = build();
    const { storageKey } = await service.createUploadUrl({
      courseId: 'c-1',
      fileName: 'a.pdf',
      mimeType: 'application/pdf',
    });

    expect(storageKey).toMatch(/^courses\/c-1\/u-1\/[\d-]+T[\d-]+Z-a\.pdf$/);
    const file = await create(storageKey);

    expect(prisma.file.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ storageKey, ownerId: 'u-1' }) }),
    );
    expect(file).not.toHaveProperty('storageKey');
  });

  it.each([
    ["another user's key", `courses/c-1/u-2/${NAME}`],
    ['a key without an uploader', `courses/c-1/${NAME}`],
    ['a key of another area of storage', `student-health/c-1/u-1/${NAME}`],
    ['an extra segment', `courses/c-1/u-1/more/${NAME}`],
    ['a parent segment', `courses/c-1/u-1/../u-2/${NAME}`],
    ['no course', `courses//u-1/${NAME}`],
    ['an empty key', ''],
    ['a value that is not text', 7],
  ])('refuses %s and writes nothing', async (_label, key) => {
    const { create, prisma } = build();

    await expect(create(key)).rejects.toThrow(new BadRequestException('El archivo no es válido. Súbelo de nuevo.'));

    expect(prisma.file.create).not.toHaveBeenCalled();
  });

  it('refuses a course of another organization and writes nothing', async () => {
    const { create, prisma } = build();

    await expect(create(`courses/c-2/u-1/${NAME}`)).rejects.toThrow(
      new ForbiddenException('El curso no pertenece a tu organización'),
    );

    expect(prisma.file.create).not.toHaveBeenCalled();
  });

  it('still downloads a file stored with an earlier key', async () => {
    const { service } = build();

    await expect(service.createDownloadUrl({ fileId: 'f-1' })).resolves.toEqual({
      downloadUrl: 'https://files.example/signed',
    });

    expect(signed[signed.length - 1]?.Key).toBe(stored.storageKey);
  });

  it('leaves the storage key out of the files it returns', async () => {
    const { service } = build();
    const query = { page: 1, pageSize: 10, skip: 0 } as never;

    const lists = await Promise.all([
      service.findAccessible(query),
      service.findOwned(query),
      service.findSharedWithMe(query),
      service.findByCourse({ page: 1, pageSize: 10, skip: 0, courseId: 'c-1' } as never),
    ]);

    for (const { data } of lists) expect(data[0]).not.toHaveProperty('storageKey');
    await expect(service.findOne('f-1')).resolves.not.toHaveProperty('storageKey');
  });
});
