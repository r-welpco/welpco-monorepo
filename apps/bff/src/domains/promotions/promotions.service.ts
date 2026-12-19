import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager, Raw } from "typeorm";
import { randomUUID } from "node:crypto";
import { PromoCode, PromoRedemption } from "./promo.entities";
import { CreatePromoDto, UpdatePromoDto, ValidatePromoDto } from "./promo.dto";
import { promoPricing, PromoSnapshot } from "./promo-pricing";
import { ServiceOffering } from "../profile-management/entities/service-offering.entity";
import { dueRequest } from "../booking/request-expiry";
import { customerHourlyChargeFromWelperRate } from "../booking/booking-pricing";

@Injectable()
export class PromotionsService {
  constructor(private readonly dataSource: DataSource) {}

  private fail(code: string, message: string): never {
    throw new BadRequestException({ code, message });
  }

  async claim(
    manager: EntityManager,
    customerId: string,
    code: string,
    hourlyRate: number,
    revision?: string,
    lock = false,
  ): Promise<PromoSnapshot> {
    if (
      typeof code !== "string" ||
      !/^[A-Z0-9_-]{3,32}$/.test(code.trim().toUpperCase())
    )
      this.fail("PROMO_INVALID", "Invalid promo code.");
    const promo = await manager.getRepository(PromoCode).findOne({
      where: { code: code.trim().toUpperCase() },
      ...(lock ? { lock: { mode: "pessimistic_write" as const } } : {}),
    });
    if (!promo) this.fail("PROMO_INVALID", "Invalid promo code.");
    if (!promo.active)
      this.fail("PROMO_INACTIVE", "This promo code is inactive.");
    if (promo.expiresAt && promo.expiresAt.getTime() <= Date.now())
      this.fail("PROMO_EXPIRED", "This promo code has expired.");
    if (lock && revision !== promo.revision)
      this.fail(
        "PROMO_CHANGED",
        "This promo code changed. Apply it again before booking.",
      );
    if (promo.usageType === "once_per_customer") {
      const owner = { promoId: promo.id, customerId };
      const usage = await manager.getRepository(PromoRedemption).find({
        where: [
          { ...owner, state: "redeemed" },
          {
            ...owner,
            state: "reserved",
            // An expired request frees the code before the next sweep. On a
            // booking claim, wait for any in-flight acceptance to record its lease.
            bookingId: Raw(id => `NOT EXISTS (
              SELECT 1 FROM booking_requests b
              WHERE b.id = ${id} AND ${dueRequest("b")}
              ${lock ? "FOR UPDATE" : ""}
            )`),
          },
        ],
      });
      if (usage.some((row) => row.state === "redeemed"))
        this.fail(
          "PROMO_ALREADY_USED",
          "You have already used this promo code.",
        );
      if (usage.length)
        this.fail(
          "PROMO_RESERVED",
          "This promo code is reserved on another booking.",
        );
    }
    promoPricing(Math.round(hourlyRate * 100), promo.percentage);
    return {
      id: promo.id,
      code: promo.code,
      percentage: promo.percentage,
      revision: promo.revision,
      usageType: promo.usageType,
    };
  }

  async validate(customerId: string, dto: ValidatePromoDto) {
    const offering = await this.dataSource
      .getRepository(ServiceOffering)
      .findOne({ where: { id: dto.offeringId, active: true } });
    if (!offering || offering.welperId === customerId)
      this.fail("PROMO_INVALID_SERVICE", "Select an available service.");
    const hourlyRate = customerHourlyChargeFromWelperRate(
      Number(offering.hourlyRate),
    );
    const promo = await this.claim(
      this.dataSource.manager,
      customerId,
      dto.code,
      hourlyRate,
    );
    const estimated = dto.durationMinutes
      ? promoPricing(
          Math.round((Math.round(hourlyRate * 100) * dto.durationMinutes) / 60),
          promo.percentage,
        )
      : null;
    return { ...promo, estimated };
  }

  async reserve(
    manager: EntityManager,
    bookingId: string,
    customerId: string,
    promo: PromoSnapshot,
  ) {
    await manager
      .getRepository(PromoRedemption)
      .save({ promoId: promo.id, bookingId, customerId, state: "reserved" });
  }

  async transition(
    manager: EntityManager,
    bookingId: string,
    state: "redeemed" | "released",
  ) {
    await manager
      .getRepository(PromoRedemption)
      .update({ bookingId, state: "reserved" }, { state });
  }

  async list() {
    const promos = await this.dataSource
      .getRepository(PromoCode)
      .find({ order: { createdAt: "DESC" } });
    const counts: Array<{ promo_id: string; state: string; count: string }> =
      await this.dataSource.query(
        "SELECT promo_id, state, count(*) AS count FROM promo_redemptions WHERE state IN ('reserved', 'redeemed') GROUP BY promo_id, state",
      );
    return promos.map((promo) => ({
      ...promo,
      status: !promo.active
        ? "inactive"
        : promo.expiresAt && promo.expiresAt.getTime() <= Date.now()
          ? "expired"
          : "active",
      reservedCount: Number(
        counts.find((c) => c.promo_id === promo.id && c.state === "reserved")
          ?.count ?? 0,
      ),
      redeemedCount: Number(
        counts.find((c) => c.promo_id === promo.id && c.state === "redeemed")
          ?.count ?? 0,
      ),
    }));
  }

  async create(dto: CreatePromoDto) {
    try {
      return await this.dataSource
        .getRepository(PromoCode)
        .save({
          ...dto,
          code: dto.code.trim().toUpperCase(),
          active: dto.active ?? false,
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          revision: randomUUID(),
        });
    } catch (err) {
      if ((err as { code?: string }).code === "23505")
        this.fail(
          "PROMO_DUPLICATE",
          "A promo code with this identifier already exists.",
        );
      throw err;
    }
  }

  async update(id: string, dto: UpdatePromoDto) {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(PromoCode);
      const promo = await repo.findOne({
        where: { id },
        lock: { mode: "pessimistic_write" },
      });
      if (!promo) throw new NotFoundException("Promo code not found");
      if (dto.expectedRevision && promo.revision !== dto.expectedRevision) {
        throw new ConflictException("This promo changed while you were editing. Reload the latest settings.");
      }
      if (dto.percentage !== undefined) promo.percentage = dto.percentage;
      if (dto.usageType !== undefined) promo.usageType = dto.usageType;
      if (dto.active !== undefined) promo.active = dto.active;
      if (dto.expiresAt !== undefined)
        promo.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
      promo.revision = randomUUID();
      return repo.save(promo);
    });
  }
}
