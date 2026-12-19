import { AuthenticatedRequest } from '@/auth';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { SCHOOL_DENIED } from '../org-scope';
import { PrismaService } from '../prisma.service';
import { SchoolsController } from './schools.controller';
import { SchoolsService } from './schools.service';

describe('SchoolsController tenancy', () => {
  const req = { user: { userId: 'u1', organizationId: 'org-a', role: 'ORG_ADMIN' } } as unknown as AuthenticatedRequest;
  let findUnique: jest.Mock;
  let service: { update: jest.Mock; updateLogo: jest.Mock; remove: jest.Mock };
  let controller: SchoolsController;

  beforeEach(() => {
    findUnique = jest.fn();
    service = {
      update: jest.fn().mockResolvedValue({ id: 's1' }),
      updateLogo: jest.fn().mockResolvedValue({ id: 's1' }),
      remove: jest.fn().mockResolvedValue({ id: 's1' }),
    };
    const prisma = { school: { findUnique } } as unknown as PrismaService;
    controller = new SchoolsController(service as unknown as SchoolsService, prisma);
  });

  const calls: [string, () => Promise<unknown>, () => jest.Mock][] = [
    ['PATCH', () => controller.update(req, { id: 's1', gradeGraceDays: 3 } as never), () => service.update],
    ['PATCH logo', () => controller.updateSchoolLogo(req, 's1', { logo: 'k' }), () => service.updateLogo],
    ['DELETE', () => controller.remove(req, 's1'), () => service.remove],
  ];

  describe.each(calls)('%s', (_name, call, spy) => {
    it('allows an admin of the same organization', async () => {
      findUnique.mockResolvedValue({ organizationId: 'org-a' });
      await expect(call()).resolves.toEqual({ id: 's1' });
      expect(spy()).toHaveBeenCalledTimes(1);
    });

    it('rejects an admin of another organization with 403', async () => {
      findUnique.mockResolvedValue({ organizationId: 'org-b' });
      await expect(call()).rejects.toThrow(new ForbiddenException(SCHOOL_DENIED));
      expect(spy()).not.toHaveBeenCalled();
    });

    it('returns 404 when the school does not exist', async () => {
      findUnique.mockResolvedValue(null);
      await expect(call()).rejects.toBeInstanceOf(NotFoundException);
      expect(spy()).not.toHaveBeenCalled();
    });
  });

  it('refuses a PATCH body without id with 403', async () => {
    await expect(controller.update(req, {} as never)).rejects.toBeInstanceOf(ForbiddenException);
    expect(findUnique).not.toHaveBeenCalled();
    expect(service.update).not.toHaveBeenCalled();
  });
});
