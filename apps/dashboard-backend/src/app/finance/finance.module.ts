import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../home/home-time';
import { PrismaModule } from '../prisma.module';
import { AccountsService } from './accounts.service';
import { ChargesService } from './charges.service';
import { FeesService } from './fees.service';
import { FinanceController } from './finance.controller';
import { GenerationService } from './generation.service';
import { CheckoutService } from './checkout.service';
import { MockCardProvider, PAYMENT_PROVIDER } from './payment-provider';
import { PaymentsService } from './payments.service';
import { StoreChargesService } from './store-charges.service';

@Module({
  imports: [PrismaModule],
  controllers: [FinanceController],
  providers: [
    AccountsService,
    ChargesService,
    FeesService,
    GenerationService,
    PaymentsService,
    CheckoutService,
    StoreChargesService,
    { provide: PAYMENT_PROVIDER, useClass: MockCardProvider },
    { provide: CLOCK, useValue: systemClock },
  ],
  exports: [AccountsService, StoreChargesService],
})
export class FinanceModule {}
