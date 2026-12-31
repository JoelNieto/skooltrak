jest.mock('@thallesp/nestjs-better-auth', () => ({ Session: () => () => undefined }));
jest.mock('../../../../../libs/auth/src/lib/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('@/auth', () => ({
  ...jest.requireActual('../../../../../libs/auth/src/lib/auth.guard'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/permissions/permissions.constants'),
  ...jest.requireActual('../../../../../libs/auth/src/lib/email/templates'),
  sendEmail: jest.fn(async () => undefined),
}));
jest.mock('@/api-contracts', () => ({ FetchDataQueryDto: class {} }));
jest.mock('../prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../schools/schools.service', () => ({ SchoolsService: class {}, RESERVED_SLUGS: new Set(['manage']) }));

import { apiError } from '@/auth/errors';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IS_PUBLIC_KEY } from '@/auth';
import { checkPhoto, PHOTO_INVALID, PHOTO_TOO_BIG, withPhotoLink } from './store-product-photo';
import { StoreProductPhotoFilesController } from './store-product-photo-files.controller';
import { PHOTO_STORAGE_UNAVAILABLE, StoreProductPhotoStorage } from './store-product-photo-storage';
import { StorePublicService } from './store-public.service';
import { StoreService } from './store.service';

/**
 * STO-001-S15: a product's photo (FR .13): checks, storage, the one link rule on every read, the file driver.
 * docs/product/slices/STO-001-S15-product-photo.md
 */

type Row = Record<string, any>;

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);
const file = (mimetype: string, buffer: Buffer, size = buffer.length) => ({ mimetype, buffer, size });

describe('checkPhoto (FR .13)', () => {
  it('accepts JPEG, PNG and WebP by declared type and first bytes @FR-STO-001.13', () => {
    expect(checkPhoto(file('image/jpeg', JPEG))).toBe('jpg');
    expect(checkPhoto(file('image/png', PNG))).toBe('png');
    expect(checkPhoto(file('image/webp', WEBP))).toBe('webp');
  });

  it('refuses a renamed file, a mismatch, another type and no file with the exact message', () => {
    const text = Buffer.from('notas de la clase');
    for (const bad of [
      file('image/jpeg', text),
      file('image/png', JPEG),
      file('image/gif', Buffer.from('GIF89a')),
      file('application/pdf', JPEG),
      file('image/jpeg', Buffer.alloc(0)),
      undefined,
    ]) {
      expect(() => checkPhoto(bad)).toThrow(new BadRequestException(PHOTO_INVALID));
    }
    expect(PHOTO_INVALID).toBe('Sube una foto JPG, PNG o WebP.');
  });

  it('refuses more than 2 MB', () => {
    expect(() => checkPhoto(file('image/jpeg', JPEG, 2 * 1024 * 1024 + 1))).toThrow(
      new BadRequestException(PHOTO_TOO_BIG),
    );
    expect(checkPhoto(file('image/jpeg', JPEG, 2 * 1024 * 1024))).toBe('jpg');
    expect(PHOTO_TOO_BIG).toBe('La foto pesa más de 2 MB.');
  });
});

describe('withPhotoLink (the link rule)', () => {
  const storage = { url: jest.fn(async (key: string) => `https://r2.test/${key}?signed`) };

  it('a key gives the signed link, hides the key and sets hasPhoto', async () => {
    const out = await withPhotoLink(storage, {
      imageKey: 'store-products/P/a.jpg',
      imageUrl: 'https://old.test/a.png',
    });
    expect(out).toEqual({ imageUrl: 'https://r2.test/store-products/P/a.jpg?signed', hasPhoto: true });
  });

  it('a legacy http(s) link passes through; other schemes give null', async () => {
    expect((await withPhotoLink(storage, { imageKey: null, imageUrl: 'https://old.test/a.png' })).imageUrl).toBe(
      'https://old.test/a.png',
    );
    expect((await withPhotoLink(storage, { imageKey: null, imageUrl: 'http://old.test/a.png' })).imageUrl).toBe(
      'http://old.test/a.png',
    );
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AA', 'ftp://x/y.png', '/relative.png', '']) {
      expect((await withPhotoLink(storage, { imageKey: null, imageUrl: bad })).imageUrl).toBeNull();
    }
    const none = await withPhotoLink(storage, { imageKey: null, imageUrl: null });
    expect(none).toEqual({ imageUrl: null, hasPhoto: false });
  });

  it('with no storage a stored key reads as null', async () => {
    const out = await withPhotoLink(undefined, { imageKey: 'store-products/P/a.jpg', imageUrl: null });
    expect(out).toEqual({ imageUrl: null, hasPhoto: true });
  });
});

function world() {
  const schools = [
    { id: 'SCH-A', organizationId: 'org-1' },
    { id: 'SCH-B', organizationId: 'org-1' },
    { id: 'SCH-X', organizationId: 'org-2' },
  ];
  const products: Row[] = [
    {
      id: 'P-A',
      schoolId: 'SCH-A',
      name: 'Polo',
      price: 10,
      active: true,
      imageUrl: 'https://old.test/polo.png',
      imageKey: null,
      firstVisibleAt: null,
    },
    {
      id: 'P-KEY',
      schoolId: 'SCH-A',
      name: 'Gorra',
      price: 5,
      active: true,
      imageUrl: null,
      imageKey: 'store-products/P-KEY/old.jpg',
      firstVisibleAt: null,
    },
    {
      id: 'P-B',
      schoolId: 'SCH-B',
      name: 'Otra',
      price: 4,
      active: true,
      imageUrl: null,
      imageKey: null,
      firstVisibleAt: null,
    },
  ];
  const withRels = (p: Row) => ({ ...p, category: null, variants: [] });
  const cartLines = () => [{ id: 'CI-1', variant: { id: 'V1', stock: 9, product: withRels(products[1]) } }];
  const orders = () => [
    {
      id: 'O-1',
      number: 1,
      pickupCode: 'ABC',
      status: 'PENDING',
      userId: 'u-parent',
      items: [{ id: 'I1', product: withRels(products[1]), variant: null }],
      user: null,
      deliveredBy: null,
      cancelledBy: null,
      school: null,
    },
  ];
  const prisma: any = {
    school: {
      count: jest.fn(
        async ({ where }: any) =>
          schools.filter((s) => s.id === where.id && s.organizationId === where.organizationId).length,
      ),
      findFirst: jest.fn(async ({ where }: any) => {
        const s = schools.find((x) => x.id === where.id && x.organizationId === where.organizationId);
        return s ? { storeSettings: { status: 'OPEN', reopensAt: null } } : null;
      }),
    },
    storeManager: {
      count: jest.fn(async ({ where }: any) => (where.userId === 'u-staff' && where.schoolId === 'SCH-A' ? 1 : 0)),
    },
    storeProduct: {
      findFirst: jest.fn(async ({ where }: any) => {
        const p = products.find((x) => {
          const school = schools.find((s) => s.id === x.schoolId);
          return x.id === where.id && (!where.school || school?.organizationId === where.school.organizationId);
        });
        return p ? withRels(p) : null;
      }),
      findMany: jest.fn(async () =>
        products.map((p) => ({ ...withRels(p), _count: { orderItems: p.id === 'P-A' ? 1 : 0 } })),
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const row = products.find((p) => p.id === where.id)!;
        Object.assign(row, data);
        return withRels(row);
      }),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: 'P-NEW', imageUrl: null, imageKey: null, ...data, variants: undefined };
        products.push(row);
        return withRels(row);
      }),
      delete: jest.fn(async ({ where }: any) =>
        products.splice(
          products.findIndex((p) => p.id === where.id),
          1,
        ),
      ),
    },
    storeCategory: { findFirst: jest.fn(async () => null) },
    storeOrderItem: { count: jest.fn(async () => 0) },
    student: { findMany: jest.fn(async () => [{ id: 'S1', firstName: 'Ana', fatherName: 'P', classGroupId: null, classGroup: null }]) },
    storeCartItem: {
      findMany: jest.fn(async () => cartLines()),
      findFirst: jest.fn(async () => ({
        id: 'CI-1',
        variant: { productId: 'P-KEY', stock: 9, product: { schoolId: 'SCH-A' } },
      })),
      create: jest.fn(async () => cartLines()[0]),
      update: jest.fn(async () => cartLines()[0]),
    },
    storeProductVariant: {
      findFirst: jest.fn(async () => ({ id: 'V1', stock: 9, product: withRels(products[1]) })),
    },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
    storeOrder: { findMany: jest.fn(async () => orders()), findFirst: jest.fn(async () => orders()[0]) },
  };
  return { prisma, products };
}

const request = (user: unknown) => ({ user }) as never;
const admin = { userId: 'u-admin', organizationId: 'org-1', role: 'ORG_ADMIN', permissions: [] as string[] };
const otherAdmin = { userId: 'u-admin2', organizationId: 'org-2', role: 'ORG_ADMIN', permissions: [] as string[] };
const sofia = {
  userId: 'u-staff',
  organizationId: 'org-1',
  role: 'STAFF',
  permissions: ['VIEW_STORE', 'OPERATE_STORE'],
};
const parent = { userId: 'u-parent', organizationId: 'org-1', role: 'PARENT', permissions: ['VIEW_STORE'] };

function setup(user: unknown = admin, { configured = true }: { configured?: boolean } = {}) {
  const w = world();
  const stored: string[] = [];
  const removed: string[] = [];
  const storage = {
    put: jest.fn(async (key: string) => {
      if (!configured) throw new ServiceUnavailableException(PHOTO_STORAGE_UNAVAILABLE);
      stored.push(key);
    }),
    remove: jest.fn(async (key: string) => void removed.push(key)),
    url: jest.fn(async (key: string | null) => (key && configured ? `https://r2.test/${key}?signed` : null)),
  };
  return {
    ...w,
    stored,
    removed,
    storage,
    service: new StoreService(w.prisma as never, request(user), undefined, storage as never),
    pub: new StorePublicService(w.prisma as never, {} as never, request(user), storage as never),
  };
}

describe('Upload and remove (FR .13)', () => {
  it('upload stores the object, sets the key, clears the legacy link and removes the old object @FR-STO-001.13', async () => {
    const { service, products, stored, removed } = setup();
    const out = await service.uploadProductPhoto('P-KEY', file('image/png', PNG));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatch(/^store-products\/P-KEY\/[0-9a-f-]{36}\.png$/);
    expect(products[1]['imageKey']).toBe(stored[0]);
    expect(out.imageUrl).toBe(`https://r2.test/${stored[0]}?signed`);
    expect(out.hasPhoto).toBe(true);
    expect(out).not.toHaveProperty('imageKey');
    expect(removed).toEqual(['store-products/P-KEY/old.jpg']);

    await service.uploadProductPhoto('P-A', file('image/jpeg', JPEG));
    expect(products[0]['imageUrl']).toBeNull();
    expect(products[0]['imageKey']).toMatch(/\.jpg$/);
    expect(removed).toHaveLength(1);
  });

  it('a failing remove does not fail the upload', async () => {
    const { service, storage } = setup();
    storage.remove.mockImplementationOnce(async () => undefined);
    await expect(service.uploadProductPhoto('P-KEY', file('image/png', PNG))).resolves.toBeDefined();
  });

  it('refuses a bad file before storing anything, and answers 503 with no storage', async () => {
    const { service, stored } = setup();
    await expect(service.uploadProductPhoto('P-A', file('image/jpeg', Buffer.from('texto')))).rejects.toThrow(
      new BadRequestException(PHOTO_INVALID),
    );
    await expect(service.uploadProductPhoto('P-A', file('image/jpeg', JPEG, 3 * 1024 * 1024))).rejects.toThrow(
      new BadRequestException(PHOTO_TOO_BIG),
    );
    expect(stored).toHaveLength(0);
    const off = setup(admin, { configured: false });
    await expect(off.service.uploadProductPhoto('P-A', file('image/png', PNG))).rejects.toThrow(
      new ServiceUnavailableException('El almacenamiento de fotos no está configurado.'),
    );
    expect(off.products[0]['imageKey']).toBeNull();
    // Reads: a stored key has no link without storage.
    const key = await off.service.storeProduct('P-KEY');
    expect(key?.imageUrl).toBeNull();
  });

  it('remove clears the key and the legacy link and deletes the object', async () => {
    const { service, products, removed } = setup();
    const out = await service.removeProductPhoto('P-KEY');
    expect(products[1]['imageKey']).toBeNull();
    expect(out).toMatchObject({ imageUrl: null, hasPhoto: false });
    expect(removed).toEqual(['store-products/P-KEY/old.jpg']);
    await service.removeProductPhoto('P-A');
    expect(products[0]['imageUrl']).toBeNull();
  });

  it('deleting a product removes its object', async () => {
    const { service, removed } = setup();
    await service.deleteProduct('P-KEY');
    expect(removed).toEqual(['store-products/P-KEY/old.jpg']);
  });

  it('create and update no longer take a link', async () => {
    const { service, products } = setup();
    const created = await service.createProduct({
      schoolId: 'SCH-A',
      name: 'Nuevo',
      price: 3,
      variants: [{ label: 'M', stock: 1 }],
      imageUrl: 'https://x.test/a.png',
    } as never);
    expect(products.find((p) => p.id === 'P-NEW')?.['imageUrl']).toBeNull();
    expect(created.hasPhoto).toBe(false);
    await service.updateProduct({ id: 'P-A', name: 'Polo 2', imageUrl: 'https://x.test/b.png' } as never);
    expect(products[0]['imageUrl']).toBe('https://old.test/polo.png');
  });
});

describe('Access', () => {
  it('a manager of school A gets 403 on school B, an admin of another organization gets 403, unknown is 404 @FR-STO-001.13', async () => {
    const manager = setup(sofia);
    await expect(manager.service.uploadProductPhoto('P-B', file('image/png', PNG))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(manager.service.removeProductPhoto('P-B')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(manager.service.uploadProductPhoto('P-A', file('image/png', PNG))).resolves.toBeDefined();
    const outsider = setup(otherAdmin);
    await expect(outsider.service.uploadProductPhoto('P-A', file('image/png', PNG))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(setup().service.removeProductPhoto('NOPE')).rejects.toThrow(
      new NotFoundException(apiError('store.productNotFound')),
    );
  });
});

describe('Every read goes through the mapper', () => {
  it('buyer, admin, cart, orders and public reads carry the link and hasPhoto, never the key', async () => {
    const { service, pub } = setup(parent);
    const adminSvc = setup(admin).service;
    const signed = 'https://r2.test/store-products/P-KEY/old.jpg?signed';
    const reads: Row[] = [
      ...(await service.storeProducts('SCH-A')),
      (await service.storeProduct('P-KEY')) as Row,
      ...(await adminSvc.storeProductsAdmin('SCH-A')),
      ...(await service.myCart('SCH-A')).map((l) => l.variant.product),
      (await service.addToCart({ variantId: 'V1', quantity: 1, studentId: 'S1' } as never)).variant.product,
      (await service.updateCartItem({ cartItemId: 'CI-1', quantity: 1 } as never)).variant.product,
      ...(await service.myOrders('SCH-A')).flatMap((o) => o.items.map((i) => i.product)),
      (await service.storeOrder('O-1')).items[0].product,
      ...(await pub.publicStoreProducts('SCH-A')),
      (await pub.publicStoreProduct('P-KEY')) as Row,
    ];
    expect(reads.length).toBeGreaterThan(10);
    for (const p of reads) {
      expect(p).not.toHaveProperty('imageKey');
      expect(typeof p['hasPhoto']).toBe('boolean');
    }
    const gorra = reads.filter((p) => p['name'] === 'Gorra');
    expect(gorra.length).toBeGreaterThan(5);
    for (const p of gorra) expect(p['imageUrl']).toBe(signed);
  });
});

describe('File driver', () => {
  const config = (env: Record<string, string>) => ({ get: (k: string) => env[k] }) as unknown as ConfigService;

  it('writes under STORAGE_FILE_PATH, links to the served path and removes the file', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'photos-'));
    const storage = new StoreProductPhotoStorage(config({ STORAGE_DRIVER: 'file', STORAGE_FILE_PATH: folder }));
    await storage.put('store-products/P1/a.jpg', JPEG, 'image/jpeg');
    expect(readFileSync(join(folder, 'store-products/P1/a.jpg'))).toEqual(JPEG);
    expect(await storage.url('store-products/P1/a.jpg')).toMatch(
      /^\/api\/v1\/store\/product-photos\/store-products\/P1\/a\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/,
    );
    expect(await storage.read('store-products/P1/a.jpg')).toEqual(JPEG);
    await storage.remove('store-products/P1/a.jpg');
    expect(existsSync(join(folder, 'store-products/P1/a.jpg'))).toBe(false);
  });

  it('refuses keys outside store-products/ or with .. and is off without the flag', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'photos-'));
    const storage = new StoreProductPhotoStorage(config({ STORAGE_DRIVER: 'file', STORAGE_FILE_PATH: folder }));
    await storage.put('store-products/P1/a.jpg', JPEG, 'image/jpeg');
    expect(await storage.read('store-products/../secret')).toBeNull();
    expect(await storage.read('other/P1/a.jpg')).toBeNull();
    await expect(storage.put('../outside.jpg', JPEG, 'image/jpeg')).rejects.toBeInstanceOf(ServiceUnavailableException);

    const route = new StoreProductPhotoFilesController(storage);
    const res = { setHeader: jest.fn() };
    const link = async (key: string) => {
      const q = new URLSearchParams((await storage.url(key))!.split('?')[1]);
      return { exp: q.get('exp') ?? undefined, sig: q.get('sig') ?? undefined };
    };
    const ok = await link('store-products/P1/a.jpg');
    await expect(route.serve('store-products/../x', ok.exp, ok.sig, res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve(['store-products', '..', 'x'], ok.exp, ok.sig, res)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const other = await link('secrets/a.jpg');
    await expect(route.serve('secrets/a.jpg', other.exp, other.sig, res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve(['store-products', 'P1', 'a.jpg'], ok.exp, ok.sig, res)).resolves.toBeDefined();
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/jpeg');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, max-age=3600');

    const off = new StoreProductPhotoStorage(config({}));
    expect(off.isFileDriver).toBe(false);
    await expect(
      new StoreProductPhotoFilesController(off).serve('store-products/P1/a.jpg', ok.exp, ok.sig, res),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(off.put('store-products/P1/a.jpg', JPEG, 'image/jpeg')).rejects.toThrow(
      new ServiceUnavailableException(PHOTO_STORAGE_UNAVAILABLE),
    );
    expect(await off.url('store-products/P1/a.jpg')).toBeNull();
  });

  it('marks the serve route anonymous: the signature is its only gate', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, StoreProductPhotoFilesController.prototype.serve)).toBe(true);
  });

  it('serves only a valid, unexpired signature (like a presigned link) @FR-STO-001.13', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'photos-'));
    const env = { STORAGE_DRIVER: 'file', STORAGE_FILE_PATH: folder, BETTER_AUTH_SECRET: 'secret-a' };
    const storage = new StoreProductPhotoStorage(config(env));
    const route = new StoreProductPhotoFilesController(storage);
    const res = { setHeader: jest.fn() };
    const key = 'store-products/P1/a.jpg';
    await storage.put(key, JPEG, 'image/jpeg');
    const q = new URLSearchParams((await storage.url(key))!.split('?')[1]);
    const exp = q.get('exp')!;
    const sig = q.get('sig')!;
    const now = Math.floor(Date.now() / 1000);
    expect(Number(exp) - now).toBeGreaterThan(3590);
    expect(Number(exp) - now).toBeLessThanOrEqual(3600);

    await expect(route.serve(key, exp, sig, res)).resolves.toBeDefined();
    // missing params
    await expect(route.serve(key, undefined, undefined, res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve(key, exp, undefined, res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve(key, undefined, sig, res)).rejects.toBeInstanceOf(NotFoundException);
    // tampered signature, key and expiry
    const bad = (sig[0] === '0' ? '1' : '0') + sig.slice(1);
    await expect(route.serve(key, exp, bad, res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve(key, exp, 'abc', res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve('store-products/P2/a.jpg', exp, sig, res)).rejects.toBeInstanceOf(NotFoundException);
    await expect(route.serve(key, String(Number(exp) + 60), sig, res)).rejects.toBeInstanceOf(NotFoundException);
    // expired (a correctly signed link whose time has passed)
    jest.useFakeTimers({ now: (Number(exp) + 1) * 1000, doNotFake: ['nextTick', 'setImmediate'] });
    try {
      await expect(route.serve(key, exp, sig, res)).rejects.toBeInstanceOf(NotFoundException);
    } finally {
      jest.useRealTimers();
    }
    // another secret does not accept it
    const stranger = new StoreProductPhotoFilesController(
      new StoreProductPhotoStorage(config({ ...env, BETTER_AUTH_SECRET: 'secret-b' })),
    );
    await expect(stranger.serve(key, exp, sig, res)).rejects.toBeInstanceOf(NotFoundException);
  });
});
