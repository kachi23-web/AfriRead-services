import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRES_PLAN_KEY, type PlanTier } from '../decorators/index.js';

const PLAN_HIERARCHY: Record<string, number> = {
  free: 0,
  plus: 1,
  ultra: 2,
};

@Injectable()
export class PlanGateGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPlan = this.reflector.getAllAndOverride<PlanTier | undefined>(
      REQUIRES_PLAN_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No plan requirement on this route — allow access
    if (!requiredPlan) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const userPlan: string = request.user?.plan ?? 'free';

    const requiredLevel = PLAN_HIERARCHY[requiredPlan] ?? 0;
    const userLevel = PLAN_HIERARCHY[userPlan] ?? 0;

    if (userLevel < requiredLevel) {
      throw new ForbiddenException({
        statusCode: 403,
        message: `This feature requires at least the "${requiredPlan}" plan.`,
        errorCode: 'PLAN_FEATURE_GATED',
      });
    }

    return true;
  }
}
