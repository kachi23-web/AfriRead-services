import { IsUUID } from 'class-validator';

export class CheckoutDto {
  @IsUUID()
  planId!: string;
}

export class CheckoutResponseDto {
  checkoutUrl!: string;
}
