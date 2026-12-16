import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from "class-validator";
import type { PromoUsageType } from "./promo.entities";

export class UpdatePromoDto {
  @IsOptional() @IsUUID() expectedRevision?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(99)
  percentage?: number;
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(["once_per_customer", "reusable"])
  usageType?: PromoUsageType;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() active?: boolean;
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  expiresAt?: string | null;
}

export class CreatePromoDto {
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z0-9_-]{3,32}$/)
  code!: string;
  @IsInt() @Min(1) @Max(99) percentage!: number;
  @IsIn(["once_per_customer", "reusable"]) usageType!: PromoUsageType;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  expiresAt?: string | null;
}

export class ValidatePromoDto {
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z0-9_-]{3,32}$/)
  code!: string;
  @IsUUID() offeringId!: string;
  @IsOptional() @IsInt() @Min(60) @Max(720) durationMinutes?: number;
}
