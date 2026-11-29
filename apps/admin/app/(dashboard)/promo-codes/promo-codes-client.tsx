"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  Flex,
  Text,
  Table,
  TableBody,
  TableCell,
  TableColumnHeaderCell,
  TableHeader,
  TableRow,
} from "@welpco/ui";
import {
  AdminErrorCallout,
  AdminSuccessCallout,
} from "@/components/admin-callout";
import {
  nativeInputProps,
  nativeSelectProps,
} from "@/components/native-form-field";
import {
  createAdminPromo,
  updateAdminPromo,
  type AdminPromo,
} from "@/lib/services/admin-promos-service";
import { promoExpiryIso, torontoDateTime } from "@/lib/promo-expiry";

function PromoForm({
  promo,
  onCancel,
  onSaved,
}: {
  promo: AdminPromo | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [percentage, setPercentage] = useState(promo?.percentage ?? 10);
  async function save(form: HTMLFormElement) {
    setError(null);
    setSaving(true);
    try {
      const data = new FormData(form);
      const settings = {
        percentage: Number(data.get("percentage")),
        usageType: data.get("usageType") as AdminPromo["usageType"],
        active: data.get("active") === "on",
        expiresAt: promoExpiryIso(String(data.get("expiry") ?? "")),
      };
      if (promo) await updateAdminPromo(promo.id, settings);
      else await createAdminPromo(String(data.get("code")), settings);
      startTransition(() => {
        router.refresh();
        onSaved();
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save promo code",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Card style={{ padding: "1rem" }}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save(event.currentTarget);
        }}
      >
        <Flex direction="column" gap="3">
          <Text weight="bold">
            {promo ? `Edit ${promo.code}` : "Create promo code"}
          </Text>
          {error && <AdminErrorCallout message={error} />}
          <Flex gap="3" wrap="wrap">
            <label>
              Code
              <br />
              <input
                {...nativeInputProps()}
                name="code"
                required
                minLength={3}
                maxLength={32}
                pattern="[A-Za-z0-9_-]{3,32}"
                defaultValue={promo?.code ?? ""}
                readOnly={!!promo}
                autoCapitalize="characters"
              />
            </label>
            <label>
              Discount (%)
              <br />
              <input
                {...nativeInputProps()}
                name="percentage"
                type="number"
                required
                min={1}
                max={99}
                step={1}
                value={percentage}
                onChange={(event) => setPercentage(Number(event.target.value))}
              />
            </label>
            <label>
              Usage per customer
              <br />
              <select
                {...nativeSelectProps()}
                name="usageType"
                defaultValue={promo?.usageType ?? "once_per_customer"}
              >
                <option value="once_per_customer">Once per customer</option>
                <option value="reusable">Reusable</option>
              </select>
            </label>
            <label>
              Expiry (Toronto time, optional)
              <br />
              <input
                {...nativeInputProps()}
                name="expiry"
                type="datetime-local"
                defaultValue={
                  promo?.expiresAt ? torontoDateTime(promo.expiresAt) : ""
                }
              />
            </label>
          </Flex>
          <label>
            <input
              type="checkbox"
              name="active"
              defaultChecked={promo?.active ?? false}
            />{" "}
            Active
          </label>
          <Text size="2" color="gray">
            Edits affect new bookings. Existing bookings keep their agreed
            discount. Disable codes to stop new uses; identifiers cannot be
            renamed or reused.
          </Text>
          {percentage > 20 && (
            <Text size="2" color="orange">
              This discount exceeds the platform’s normal share and can create a
              Welpco loss. Welper earnings remain intact.
            </Text>
          )}
          <Flex gap="2">
            <Button type="submit" disabled={saving || refreshing}>
              {saving || refreshing ? "Saving…" : "Save promo code"}
            </Button>
            <Button
              type="button"
              variant="soft"
              disabled={saving || refreshing}
              onClick={onCancel}
            >
              Cancel
            </Button>
          </Flex>
        </Flex>
      </form>
    </Card>
  );
}

const PROMO_PAGE_SIZE = 25;

export function PromoCodesClient({ promos }: { promos: AdminPromo[] }) {
  const [editing, setEditing] = useState<AdminPromo | null | undefined>(
    undefined,
  );
  const [saved, setSaved] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);
  const term = search.trim().toLowerCase();
  const matching = promos.filter(
    (promo) =>
      (!term || promo.code.toLowerCase().includes(term)) &&
      (status === "all" || promo.active === (status === "active")),
  );
  const pageCount = Math.max(1, Math.ceil(matching.length / PROMO_PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = matching.slice((current - 1) * PROMO_PAGE_SIZE, current * PROMO_PAGE_SIZE);
  return (
    <Flex direction="column" gap="4">
      {saved && <AdminSuccessCallout message="Promo code saved." />}
      <Button
        style={{ alignSelf: "start" }}
        onClick={() => {
          setSaved(false);
          setEditing(null);
        }}
      >
        Create promo code
      </Button>
      {editing !== undefined && (
        <PromoForm
          key={editing?.id ?? "new"}
          promo={editing}
          onCancel={() => {
            setEditing(undefined);
          }}
          onSaved={() => {
            setEditing(undefined);
            setSaved(true);
          }}
        />
      )}
      <Flex gap="3" align="center" wrap="wrap">
        <input
          {...nativeInputProps()}
          type="search"
          aria-label="Search promo codes"
          placeholder="Search by code"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <select
          {...nativeSelectProps()}
          aria-label="Filter by status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as typeof status);
            setPage(1);
          }}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <Text size="2" color="gray">
          {matching.length} of {promos.length} codes
        </Text>
      </Flex>
      <Card style={{ overflowX: "auto" }}>
        <Table>
          <TableHeader>
            <TableRow>
              {[
                "Code",
                "Discount",
                "Usage",
                "Status",
                "Expiry (Toronto)",
                "Reserved",
                "Redeemed",
                "",
              ].map((label) => (
                <TableColumnHeaderCell key={label}>
                  {label}
                </TableColumnHeaderCell>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={8}>
                  {promos.length === 0 ? "No promo codes yet." : "No promo codes match."}
                </TableCell>
              </TableRow>
            )}
            {visible.map((promo) => (
              <TableRow key={promo.id}>
                <TableCell>{promo.code}</TableCell>
                <TableCell>{promo.percentage}%</TableCell>
                <TableCell>
                  {promo.usageType === "reusable"
                    ? "Reusable"
                    : "Once per customer"}
                </TableCell>
                <TableCell>
                  <Badge color={promo.status === "active" ? "green" : "gray"}>
                    {promo.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  {promo.expiresAt
                    ? torontoDateTime(promo.expiresAt).replace("T", " ")
                    : "None"}
                </TableCell>
                <TableCell>{promo.reservedCount}</TableCell>
                <TableCell>{promo.redeemedCount}</TableCell>
                <TableCell>
                  <Button
                    variant="soft"
                    onClick={() => {
                      setSaved(false);
                      setEditing(promo);
                    }}
                  >
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {pageCount > 1 && (
        <Flex gap="2" align="center">
          <Button variant="soft" disabled={current <= 1} onClick={() => setPage(current - 1)}>
            Previous
          </Button>
          <Text size="2" color="gray">
            Page {current} of {pageCount}
          </Text>
          <Button variant="soft" disabled={current >= pageCount} onClick={() => setPage(current + 1)}>
            Next
          </Button>
        </Flex>
      )}
    </Flex>
  );
}
