import { Body, Controller, Post, UseGuards, HttpCode } from "@nestjs/common";
import {
  JwtAuthGuard,
  RolesGuard,
  Roles,
  SignupCompletedGuard,
  CurrentUser,
  CurrentUserData,
} from "../../common/auth";
import { EmailVerifiedGuard } from "../../common/guards/email-verified.guard";
import { RateLimitGuard } from "../user-management/auth/guards/rate-limit.guard";
import { RateLimit } from "../user-management/auth/decorators/rate-limit.decorator";
import { PromotionsService } from "./promotions.service";
import { ValidatePromoDto } from "./promo.dto";

@Controller("promotions")
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
  SignupCompletedGuard,
  EmailVerifiedGuard,
  RateLimitGuard,
)
@Roles("customer")
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}
  @Post("validate")
  @HttpCode(200)
  @RateLimit({
    ttl: 60,
    limit: 20,
    keyGenerator: (req) =>
      `promo-validate:${(req as typeof req & { user?: { userId?: string } }).user?.userId ?? req.ip}`,
  })
  validate(
    @CurrentUser() user: CurrentUserData,
    @Body() dto: ValidatePromoDto,
  ) {
    return this.promotions.validate(user.userId, dto);
  }
}
