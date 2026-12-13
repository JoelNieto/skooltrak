// Same `@/auth` shim as the other access specs: serve the guards, decorators and Perm from source.
jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
}));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {} }));

import { PERMISSIONS_KEY } from '@/auth';
import { MeController } from './me.controller';

describe('GET v1/me/schools access', () => {
  it('needs no permission, so a parent without VIEW_SCHOOLS gets the list', async () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MeController)).toBeUndefined();
    expect(Reflect.getMetadata(PERMISSIONS_KEY, MeController.prototype.schools)).toBeUndefined();

    const mySchools = jest.fn(async () => [{ id: 's1', storeStatus: 'OPEN' }]);
    const controller = new MeController({ mySchools } as never, {} as never);
    const user = { userId: 'p1', organizationId: 'org-1', role: 'PARENT' };
    await expect(controller.schools({ user } as never)).resolves.toEqual([{ id: 's1', storeStatus: 'OPEN' }]);
    expect(mySchools).toHaveBeenCalledWith(user);
  });
});
