import { AllowAnonymous } from '@/auth';
import { Controller, Get, NotFoundException, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { extname } from 'node:path';
import { PHOTO_KEY_PREFIX, StoreProductPhotoStorage } from './store-product-photo-storage';

const CONTENT_TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/**
 * STO-001-S15: serves the photos of the file storage driver (`STORAGE_DRIVER=file`, e2e) behind a signed link
 * (`exp` + `sig`, made by `StoreProductPhotoStorage.url`), like an R2 presigned URL: no session, since `<img>` can't send the bearer header.
 * Without the flag every request answers 404, as if the route didn't exist. Not in the OpenAPI document.
 */
@ApiExcludeController()
@Controller('v1/store/product-photos')
export class StoreProductPhotoFilesController {
  constructor(private readonly storage: StoreProductPhotoStorage) {}

  @AllowAnonymous()
  @Get('*key')
  async serve(
    @Param('key') param: string | string[],
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res({ passthrough: true }) res: { setHeader(k: string, v: string): void },
  ) {
    const key = Array.isArray(param) ? param.join('/') : param;
    if (
      !this.storage.isFileDriver ||
      !key.startsWith(PHOTO_KEY_PREFIX) ||
      key.split('/').includes('..') ||
      !this.storage.verify(key, exp, sig)
    ) {
      throw new NotFoundException();
    }
    const bytes = await this.storage.read(key);
    if (!bytes) throw new NotFoundException();
    res.setHeader('Content-Type', CONTENT_TYPES[extname(key).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return new StreamableFile(bytes);
  }
}
