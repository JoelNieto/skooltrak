import { $Enums } from '@generated/prisma';
import { ApiProperty } from '@nestjs/swagger';

/** STO-001-S08: a child the caller can buy for in this store, with how their order can be delivered. */
export class StoreCheckoutChild {
  @ApiProperty()
  id: string;

  @ApiProperty()
  firstName: string;

  /** The child's current class group, or null when they have none (then classroom delivery isn't offered). */
  @ApiProperty({ type: String, nullable: true })
  classGroupName: string | null;

  /** BR .13: the delivery methods the store offers for this child, classroom first. */
  @ApiProperty({ enum: $Enums.StoreDeliveryMethod, enumName: 'StoreDeliveryMethod', isArray: true })
  deliveryMethods: $Enums.StoreDeliveryMethod[];
}

/** STO-001-S16 BR .14 / STO-001-S08: what the caller is offered at checkout in this store. */
export class StoreCheckoutOptions {
  @ApiProperty({ enum: $Enums.StorePaymentMethod, enumName: 'StorePaymentMethod', isArray: true })
  methods: $Enums.StorePaymentMethod[];

  /** STO-001-S10: the cart has a digital line, so pay at pickup isn't offered. */
  @ApiProperty()
  hasDigital: boolean;

  /** STO-001-S09 BR .14: why the family account isn't offered, when the store has it on and a child of the cart has no account. */
  @ApiProperty({ type: String, nullable: true })
  familyAccountUnavailable: string | null;

  /** BR .12: the caller's children who are linked, in this school and actively enrolled (the "Comprando para" chips). */
  @ApiProperty({ type: [StoreCheckoutChild] })
  children: StoreCheckoutChild[];

  /** True for teachers, staff and admins: they can buy "Para mí" (always pickup). Guardians can't. */
  @ApiProperty()
  canBuyForMe: boolean;

  /** BR .13: the delivery methods "Para mí" has (pickup, when the store has it on). */
  @ApiProperty({ enum: $Enums.StoreDeliveryMethod, enumName: 'StoreDeliveryMethod', isArray: true })
  selfDeliveryMethods: $Enums.StoreDeliveryMethod[];

  @ApiProperty({ type: String, nullable: true })
  pickupLocation: string | null;

  @ApiProperty({ type: String, nullable: true })
  pickupHours: string | null;
}
