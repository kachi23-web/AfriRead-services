export class SubscriptionDto {
  id!: string;
  planId!: string;
  planName!: string;
  status!: string;
  currentPeriodStart!: string | null;
  currentPeriodEnd!: string | null;
  features!: Record<string, unknown> | null;
}

export class FreeTierDto {
  planName!: 'free';
  status!: 'active';
  features!: Record<string, unknown> | null;
}

export type SubscriptionResponseDto = SubscriptionDto | FreeTierDto;
