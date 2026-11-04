import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../../common/auth";
import { EmailVerifiedGuardModule } from "../../common/guards/email-verified.guard.module";
import { RateLimitGuard } from "../user-management/auth/guards/rate-limit.guard";
import { PromoCode, PromoRedemption } from "./promo.entities";
import { PromotionsController } from "./promotions.controller";
import { PromotionsService } from "./promotions.service";

@Module({
  imports: [
    TypeOrmModule.forFeature([PromoCode, PromoRedemption]),
    AuthModule,
    EmailVerifiedGuardModule,
  ],
  controllers: [PromotionsController],
  providers: [PromotionsService, RateLimitGuard],
  exports: [PromotionsService],
})
export class PromotionsModule {}
