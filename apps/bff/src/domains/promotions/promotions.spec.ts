import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { DataSource, EntityManager } from "typeorm";
import { PromotionsService } from "./promotions.service";
import { PromoCode } from "./promo.entities";
import { promoPricing, promoWelperRefundCents } from "./promo-pricing";
import { CreatePromoDto, UpdatePromoDto } from "./promo.dto";

describe("promo rules", () => {
  const promo = {
    id: "promo",
    code: "WELCOME10",
    percentage: 10,
    active: true,
    expiresAt: null,
    revision: "v1",
    usageType: "once_per_customer",
  };
  let service: PromotionsService;
  let repo: { findOne: jest.Mock };
  let uses: { find: jest.Mock; update: jest.Mock; save: jest.Mock };
  let manager: EntityManager;
  beforeEach(() => {
    repo = { findOne: jest.fn().mockResolvedValue({ ...promo }) };
    uses = {
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
      save: jest.fn(),
    };
    manager = {
      getRepository: (entity: unknown) => (entity === PromoCode ? repo : uses),
    } as unknown as EntityManager;
    service = new PromotionsService({ manager } as DataSource);
  });

  it("normalizes codes, returns snapshots, and only locks booking claims", async () => {
    expect(
      await service.claim(manager, "customer", " welcome10 ", 25),
    ).toMatchObject({ code: "WELCOME10", percentage: 10 });
    expect(repo.findOne).toHaveBeenLastCalledWith({
      where: { code: "WELCOME10" },
    });
    await service.claim(manager, "customer", "WELCOME10", 25, "v1", true);
    expect(repo.findOne).toHaveBeenLastCalledWith({
      where: { code: "WELCOME10" },
      lock: { mode: "pessimistic_write" },
    });
    expect(uses.save).not.toHaveBeenCalled();
  });
  it.each([
    ["PROMO_INVALID", null],
    ["PROMO_INACTIVE", { ...promo, active: false }],
    ["PROMO_EXPIRED", { ...promo, expiresAt: new Date(0) }],
  ])("rejects unavailable codes with %s", async (code, row) => {
    repo.findOne.mockResolvedValue(row);
    await expect(
      service.claim(manager, "customer", "WELCOME10", 25),
    ).rejects.toMatchObject({ response: { code } });
  });
  it("rejects expiry at the exact current instant", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-10-13T16:00:00Z"));
    try {
      repo.findOne.mockResolvedValue({ ...promo, expiresAt: new Date() });
      await expect(
        service.claim(manager, "customer", "WELCOME10", 25),
      ).rejects.toMatchObject({ response: { code: "PROMO_EXPIRED" } });
    } finally {
      jest.useRealTimers();
    }
  });
  it("rejects a stale revision before reserving", async () => {
    await expect(
      service.claim(manager, "customer", "WELCOME10", 25, "old", true),
    ).rejects.toMatchObject({ response: { code: "PROMO_CHANGED" } });
    expect(uses.save).not.toHaveBeenCalled();
  });
  it.each([
    ["reserved", "PROMO_RESERVED"],
    ["redeemed", "PROMO_ALREADY_USED"],
  ])("blocks a single-use code that is %s", async (state, code) => {
    uses.find.mockResolvedValue([{ state }]);
    await expect(
      service.claim(manager, "customer", "WELCOME10", 25),
    ).rejects.toMatchObject({ response: { code } });
  });
  it("allows a reusable code despite previous reservations and redemptions", async () => {
    repo.findOne.mockResolvedValue({ ...promo, usageType: "reusable" });
    expect(
      await service.claim(manager, "customer", "WELCOME10", 25),
    ).toMatchObject({ usageType: "reusable" });
    expect(uses.find).not.toHaveBeenCalled();
  });
  it("transitions only reserved uses, so repeated release cannot restore a redeemed use", async () => {
    await service.transition(manager, "booking", "redeemed");
    await service.transition(manager, "booking", "released");
    expect(uses.update.mock.calls).toEqual([
      [{ bookingId: "booking", state: "reserved" }, { state: "redeemed" }],
      [{ bookingId: "booking", state: "reserved" }, { state: "released" }],
    ]);
  });
  it("rounds discounts once in cents and keeps the whole percentage", () => {
    expect(promoPricing(12501, 10)).toEqual({
      originalSubtotalCents: 12501,
      discountCents: 1250,
      subtotalCents: 11251,
    });
    expect(promoPricing(5000, 99).subtotalCents).toBe(50);
    expect(() => promoPricing(4900, 99)).toThrow();
    expect(promoPricing(12500)).toEqual({
      originalSubtotalCents: 12500,
      discountCents: 0,
      subtotalCents: 12500,
    });
  });
  it("allocates cumulative refunds from original Welper gross, including a full subsidized refund", () => {
    expect(promoWelperRefundCents(10000, 2825, 5650)).toBe(5000);
    expect(promoWelperRefundCents(10000, 5650, 5650)).toBe(10000);
    expect(promoWelperRefundCents(10000, 6000, 5650)).toBe(10000);
  });
  it.each([0, 100, 1.5, null])(
    "rejects an invalid admin percentage %s",
    async (percentage) => {
      expect(
        (await validate(plainToInstance(UpdatePromoDto, { percentage })))
          .length,
      ).toBeGreaterThan(0);
    },
  );
  it("accepts normalized codes and nullable expiry but rejects invalid identifiers", async () => {
    expect(
      await validate(
        plainToInstance(CreatePromoDto, {
          code: " welcome10 ",
          percentage: 10,
          usageType: "once_per_customer",
          expiresAt: null,
        }),
      ),
    ).toEqual([]);
    expect(
      (
        await validate(
          plainToInstance(CreatePromoDto, {
            code: "💚",
            percentage: 10,
            usageType: "reusable",
          }),
        )
      ).length,
    ).toBeGreaterThan(0);
  });
});
