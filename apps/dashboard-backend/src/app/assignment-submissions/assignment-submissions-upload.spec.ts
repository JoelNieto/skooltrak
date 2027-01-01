import { BadRequestException } from '@nestjs/common';
import { AssignmentSubmissionsService } from './assignment-submissions.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: async () => 'https://files.example/signed' }));

const NAME = '2026-11-16T14-00-00-000Z-a.pdf';

describe('AssignmentSubmissionsService: the key of a hand-in', () => {
  function build() {
    const tx = {
      assignmentSubmission: { delete: jest.fn(), create: jest.fn(async () => ({ id: 'sub-2' })) },
      file: { delete: jest.fn(), create: jest.fn(async () => ({ id: 'f-2' })) },
    };
    const prisma = {
      student: { findFirst: jest.fn(async () => ({ id: 'st-1' })) },
      assignment: { findFirst: jest.fn(async () => ({ course: { enrollments: [{ id: 'e-1' }] } })) },
      // An earlier hand-in, which an accepted one replaces.
      assignmentSubmission: { findUnique: jest.fn(async () => ({ id: 'sub-1', fileId: 'f-1' })) },
      $transaction: jest.fn(async (work: (client: typeof tx) => unknown) => work(tx)),
    };
    const config = { get: (key: string) => `test-${key}` };
    const request = { user: { userId: 'u-1', organizationId: 'org-1', role: 'STUDENT' } };
    const service = new AssignmentSubmissionsService(prisma as never, config as never, request as never, {} as never);
    const submit = (storageKey: unknown) =>
      service.createSubmission({
        assignmentId: 'a-1',
        fileName: 'a.pdf',
        mimeType: 'application/pdf',
        fileSize: 10,
        storageKey: storageKey as string,
      });
    return { service, submit, prisma, tx };
  }

  it('saves the key issued for this upload, replacing the earlier hand-in', async () => {
    const { service, submit, tx } = build();
    const { storageKey } = await service.createUploadUrl({
      assignmentId: 'a-1',
      fileName: 'a..b final.pdf',
      mimeType: 'application/pdf',
    });

    await expect(submit(storageKey)).resolves.toEqual({ id: 'sub-2' });

    expect(tx.file.create).toHaveBeenCalledWith({ data: expect.objectContaining({ storageKey }) });
    expect(tx.file.delete).toHaveBeenCalledWith({ where: { id: 'f-1' } });
  });

  it.each([
    ["another student's key", `assignments/a-1/st-2/${NAME}`],
    ["another assignment's key", `assignments/a-2/st-1/${NAME}`],
    ['a key of another area of storage', `student-health/org-1/st-1/${NAME}`],
    ['an extra segment', `assignments/a-1/st-1/more/${NAME}`],
    ['a parent segment', `assignments/a-1/st-1/../st-2/${NAME}`],
    ['an empty key', ''],
    ['a value that is not text', 7],
  ])('refuses %s and writes nothing', async (_label, key) => {
    const { submit, prisma, tx } = build();

    await expect(submit(key)).rejects.toThrow(new BadRequestException('El archivo no es válido. Súbelo de nuevo.'));

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.file.create).not.toHaveBeenCalled();
    expect(tx.file.delete).not.toHaveBeenCalled();
  });
});
