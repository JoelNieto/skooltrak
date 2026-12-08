import { ForbiddenException } from '@nestjs/common';
import { AssignmentSubmissionsService } from './assignment-submissions.service';

jest.mock('../prisma.service', () => ({ PrismaService: class {} }));

/** The R2 settings are only needed to sign upload/download URLs, never to list or review submissions. */
describe('AssignmentSubmissionsService without R2 configuration', () => {
  const ORG = 'org-1';

  function build() {
    const prisma = {
      assignment: { findFirst: jest.fn().mockResolvedValue({ id: 'a-1', courseId: 'c-1' }) },
      student: { findMany: jest.fn().mockResolvedValue([{ id: 's-1' }]) },
      assignmentSubmission: { findMany: jest.fn().mockResolvedValue([{ id: 'sub-1', studentId: 's-1' }]) },
      user: { findUnique: jest.fn().mockResolvedValue({ role: { name: 'TEACHER' } }) },
      file: { findFirst: jest.fn().mockResolvedValue({ id: 'f-1', name: 'a.pdf', storageKey: 'k', ownerId: 'u-1' }) },
    };
    const config = { get: jest.fn().mockReturnValue(undefined) };
    const request = { user: { userId: 'u-1', organizationId: ORG, role: 'TEACHER' } };
    const service = new AssignmentSubmissionsService(prisma as never, config as never, request as never);
    return { service };
  }

  it('lists the course roster with its submissions', async () => {
    const { service } = build();

    await expect(service.getStudentsForAssignment('a-1')).resolves.toEqual([
      { id: 's-1', assignmentSubmissions: [{ id: 'sub-1', studentId: 's-1' }] },
    ]);
  });

  it('still refuses to sign a download URL', async () => {
    const { service } = build();

    await expect(service.createDownloadUrl('f-1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
