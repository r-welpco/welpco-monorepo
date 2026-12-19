import { DataSource } from "typeorm";
import { randomUUID } from "node:crypto";
import { PromoCode, PromoRedemption } from "./promo.entities";
import { PromotionsService } from "./promotions.service";
import { CustomerPromoCodes20261013120000 } from "./migrations/20261013120000-CustomerPromoCodes";

// Opt-in, dedicated disposable database only. Never point this at an application database.
const url = process.env.PROMO_TEST_DATABASE_URL;
(url ? describe : describe.skip)(
  "promo PostgreSQL transaction integration",
  () => {
    let db: DataSource;
    let service: PromotionsService;
    const schema = `promo_test_${randomUUID().replace(/-/g, "")}`;
    const customerId = randomUUID();
    beforeAll(async () => {
      db = await new DataSource({
        type: "postgres",
        url,
        schema,
        extra: { options: `-c search_path=${schema},public` },
        entities: [PromoCode, PromoRedemption],
        synchronize: false,
      }).initialize();
      await db.query(`CREATE SCHEMA ${schema}`);
      await db.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
      await db.query("CREATE TABLE user_accounts (id uuid PRIMARY KEY)");
      await db.query(`CREATE TABLE booking_requests (
        id uuid PRIMARY KEY, status text NOT NULL DEFAULT 'pending',
        request_expires_at timestamptz, payment_authorization_lease_until timestamptz
      )`);
      await db.query(
        "CREATE TABLE booking_service_receipts (id uuid PRIMARY KEY)",
      );
      await db.query("CREATE TABLE welper_payout_ledger (id uuid PRIMARY KEY)");
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      try {
        await new CustomerPromoCodes20261013120000().up(runner);
        await runner.commitTransaction();
      } catch (err) {
        await runner.rollbackTransaction();
        throw err;
      } finally {
        await runner.release();
      }
      await db.query("INSERT INTO user_accounts VALUES ($1)", [customerId]);
      service = new PromotionsService(db);
    });
    afterAll(async () => {
      if (db?.isInitialized) {
        await db.query(`DROP SCHEMA ${schema} CASCADE`);
        await db.destroy();
      }
    });

    async function reserve(code: string, revision: string, fail = false) {
      const bookingId = randomUUID();
      return db.transaction(async (manager) => {
        const snapshot = await service.claim(
          manager,
          customerId,
          code,
          125,
          revision,
          true,
        );
        await manager.query(
          "INSERT INTO booking_requests(id, promo) VALUES ($1, $2)",
          [bookingId, snapshot],
        );
        await service.reserve(manager, bookingId, customerId, snapshot);
        if (fail) throw new Error("booking failure");
        return bookingId;
      });
    }

    it("allows only one simultaneous single-use booking, and persists its snapshot", async () => {
      const promo = await service.create({
        code: "SINGLE10",
        percentage: 10,
        usageType: "once_per_customer",
        active: true,
      });
      const results = await Promise.allSettled([
        reserve(promo.code, promo.revision),
        reserve(promo.code, promo.revision),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({
        reason: { response: { code: "PROMO_RESERVED" } },
      });
      const rows = await db
        .getRepository(PromoRedemption)
        .find({ where: { promoId: promo.id } });
      expect(rows).toHaveLength(1);
      await db.transaction((manager) =>
        service.transition(manager, rows[0].bookingId, "redeemed"),
      );
      await db.transaction((manager) =>
        service.transition(manager, rows[0].bookingId, "released"),
      );
      expect(
        (
          await db
            .getRepository(PromoRedemption)
            .findOneByOrFail({ id: rows[0].id })
        ).state,
      ).toBe("redeemed");
      await expect(reserve(promo.code, promo.revision)).rejects.toMatchObject({
        response: { code: "PROMO_ALREADY_USED" },
      });
      const changed = await service.update(promo.id, {
        percentage: 25,
        active: false,
      });
      expect(changed.revision).not.toBe(promo.revision);
      await expect(service.update(promo.id, { expectedRevision: promo.revision, active: true }))
        .rejects.toThrow(/changed while you were editing/);
      const booked = await db.query(
        "SELECT promo FROM booking_requests WHERE id = $1",
        [rows[0].bookingId],
      );
      expect(booked[0].promo.percentage).toBe(10);
    });

    it("allows reuse at expiry before cleanup, but protects the acceptance lease and the new reservation", async () => {
      const promo = await service.create({
        code: "EXPIRY10", percentage: 10, usageType: "once_per_customer", active: true,
      });
      const first = await reserve(promo.code, promo.revision);
      await db.query(`UPDATE booking_requests SET request_expires_at = now(),
        payment_authorization_lease_until = now() + interval '1 minute' WHERE id = $1`, [first]);
      const claim = () => service.claim(db.manager, customerId, promo.code, 125);
      await expect(claim()).rejects.toMatchObject({ response: { code: "PROMO_RESERVED" } });
      await db.query("UPDATE booking_requests SET payment_authorization_lease_until = now() WHERE id = $1", [first]);
      await expect(claim()).resolves.toMatchObject({ id: promo.id });
      const results = await Promise.allSettled([
        reserve(promo.code, promo.revision),
        reserve(promo.code, promo.revision),
      ]);
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
      await db.transaction(manager => service.transition(manager, first, "released"));
      await expect(claim()).rejects.toMatchObject({ response: { code: "PROMO_RESERVED" } });
    });

    it("allows repeated reusable bookings, then respects conversion to single-use", async () => {
      const promo = await service.create({
        code: "REPEAT10",
        percentage: 10,
        usageType: "reusable",
        active: true,
      });
      expect(
        await Promise.all([
          reserve(promo.code, promo.revision),
          reserve(promo.code, promo.revision),
        ]),
      ).toHaveLength(2);
      const changed = await service.update(promo.id, {
        usageType: "once_per_customer",
      });
      await expect(
        reserve(changed.code, changed.revision),
      ).rejects.toMatchObject({ response: { code: "PROMO_RESERVED" } });
    });

    it("rolls back reservations with failed bookings and releases cancelled/declined reservations", async () => {
      const promo = await service.create({
        code: "RELEASE10",
        percentage: 10,
        usageType: "once_per_customer",
        active: true,
      });
      await expect(reserve(promo.code, promo.revision, true)).rejects.toThrow(
        "booking failure",
      );
      expect(
        await db
          .getRepository(PromoRedemption)
          .count({ where: { promoId: promo.id } }),
      ).toBe(0);
      const bookingId = await reserve(promo.code, promo.revision);
      await db.transaction((manager) =>
        service.transition(manager, bookingId, "released"),
      );
      await db.transaction((manager) =>
        service.transition(manager, bookingId, "released"),
      );
      await expect(reserve(promo.code, promo.revision)).resolves.toBeDefined();
    });

    it("enforces unique identifiers and reports reserved/redeemed counts", async () => {
      await expect(
        service.create({
          code: "single10",
          percentage: 20,
          usageType: "reusable",
        }),
      ).rejects.toMatchObject({ response: { code: "PROMO_DUPLICATE" } });
      expect(
        (await service.list()).find((p) => p.code === "SINGLE10"),
      ).toMatchObject({ redeemedCount: 1, reservedCount: 0 });
    });
  },
);
