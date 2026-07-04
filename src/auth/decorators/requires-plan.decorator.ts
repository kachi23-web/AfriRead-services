import { SetMetadata } from '@nestjs/common';

export const REQUIRES_PLAN_KEY = 'requiresPlan';

export type PlanTier = 'plus' | 'ultra';

/**
 * Marks a route as requiring a minimum subscription plan tier.
 * Plan hierarchy: free < plus < ultra
 */
export const RequiresPlan = (plan: PlanTier) =>
  SetMetadata(REQUIRES_PLAN_KEY, plan);
