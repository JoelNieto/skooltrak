import { $Enums } from '@generated/prisma';
import { ApiProperty } from '@nestjs/swagger';

/** STO-001-S16 BR .14: the payment methods offered to the caller in this store, in order. */
export class StoreCheckoutOptions {
  @ApiProperty({ enum: $Enums.StorePaymentMethod, enumName: 'StorePaymentMethod', isArray: true })
  methods: $Enums.StorePaymentMethod[];
}
