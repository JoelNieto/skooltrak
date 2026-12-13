import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { PrismaModule } from '../prisma.module';
import { SchoolsModule } from '../schools/schools.module';
import { StoreManageController } from './store-manage.controller';
import { StoreManageService } from './store-manage.service';
import { StoreManagersService } from './store-managers.service';
import { StoreSummaryService } from './store-summary.service';
import { StorePublicController } from './store-public.controller';
import { StoreProductPhotoFilesController } from './store-product-photo-files.controller';
import { StoreProductPhotoStorage } from './store-product-photo-storage';
import { StoreController } from './store.controller';
import { StorePublicService } from './store-public.service';
import { StoreReopenService } from './store-reopen.service';
import { StoreService } from './store.service';

@Module({
  controllers: [StoreController, StorePublicController, StoreManageController, StoreProductPhotoFilesController],
  imports: [PrismaModule, SchoolsModule, FinanceModule],
  providers: [StoreService, StorePublicService, StoreManageService, StoreManagersService, StoreSummaryService, StoreProductPhotoStorage, StoreReopenService],
  exports: [StoreService, StorePublicService],
})
export class StoreModule {}
