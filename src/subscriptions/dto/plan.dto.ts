export class PlanDto {
  id!: string;
  name!: string;
  priceAmount!: number;
  priceCurrency!: string;
  interval!: string;
  features!: Record<string, unknown> | null;
}
