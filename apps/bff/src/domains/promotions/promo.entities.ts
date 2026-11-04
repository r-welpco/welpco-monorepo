import { Column, Entity, Index } from "typeorm";
import { BaseEntity } from "../../common/base-entity";

export type PromoUsageType = "once_per_customer" | "reusable";

@Entity("promo_codes")
export class PromoCode extends BaseEntity {
  @Column({ unique: true, length: 32 }) code!: string;
  @Column({ type: "int" }) percentage!: number;
  @Column({ name: "usage_type", length: 32 }) usageType!: PromoUsageType;
  @Column({ default: false }) active!: boolean;
  @Column({ name: "expires_at", type: "timestamptz", nullable: true })
  expiresAt!: Date | null;
  @Column({ type: "uuid" }) revision!: string;
}

@Entity("promo_redemptions")
@Index(["promoId", "customerId", "state"])
export class PromoRedemption extends BaseEntity {
  @Column({ name: "promo_id", type: "uuid" }) promoId!: string;
  @Column({ name: "customer_id", type: "uuid" }) customerId!: string;
  @Column({ name: "booking_id", type: "uuid", unique: true })
  bookingId!: string;
  @Column({ length: 16, default: "reserved" }) state!:
    | "reserved"
    | "redeemed"
    | "released";
}
