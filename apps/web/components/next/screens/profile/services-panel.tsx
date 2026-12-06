"use client";

/**
 * Services a Welper offers: a short list with the rate and what the customer
 * pays, and an editor that opens in place of the list.
 */

import { useMemo, useState } from "react";
import { Briefcase, Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  customerHourlyChargeFromWelperRate,
  formatHourlyRateCurrency,
} from "@welpco/ui/platform/profile-management";

import {
  Badge,
  Btn,
  Callout,
  Field,
  FormLine,
  Input,
  Switch,
  Textarea,
} from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { useCategoriesByParent, useContentCategories } from "@/lib/hooks/use-content";
import {
  useCreateServiceOffering,
  useDeleteServiceOffering,
  useServiceOfferings,
  useUpdateServiceOffering,
} from "@/lib/hooks/use-profile";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import type { ServiceOffering } from "@/types";

import { Panel, SaveFoot, type PanelStatus } from "@/components/next/ui/panel";

/** Same bounds as the BFF's service offering rules. */
const NAME_MAX = 80;
const RATE_MIN = 1;
const RATE_MAX = 1000;
const EXPERIENCE_MAX = 50;
const DESCRIPTION_MIN = 10;
const DESCRIPTION_MAX = 1000;

interface FormValues {
  name: string;
  categoryId: string;
  subcategoryIds: string[];
  description: string;
  rate: string;
  experience: string;
  active: boolean;
}

type FormField = "name" | "categoryId" | "subcategoryIds" | "description" | "rate" | "experience";

const EMPTY: FormValues = {
  name: "",
  categoryId: "",
  subcategoryIds: [],
  description: "",
  rate: "",
  experience: "",
  active: true,
};

/**
 * The API stores one text: "Name. Description". The first sentence is shown
 * as the service name everywhere, so the form edits the two parts apart.
 */
function splitDescription(text: string): { name: string; description: string } {
  const parts = text.split(".");
  if (parts.length < 2) return { name: "", description: text };
  return { name: parts[0]?.trim() ?? "", description: parts.slice(1).join(".").trim() };
}

function joinDescription(name: string, description: string): string {
  const cleanName = name.trim().replace(/\.+$/, "");
  return cleanName ? `${cleanName}. ${description.trim()}` : description.trim();
}

function parseAmount(text: string): number {
  return Number(text.trim().replace(",", "."));
}

function toForm(offering: ServiceOffering): FormValues {
  const { name, description } = splitDescription(offering.description ?? "");
  return {
    name,
    categoryId: offering.categoryId,
    subcategoryIds: offering.subcategoryIds ?? [],
    description,
    // The API can send "18.00"; show it as the Welper would type it.
    rate: offering.hourlyRate ? String(Number(offering.hourlyRate)) : "",
    experience: String(offering.experienceYears ?? ""),
    active: offering.active !== false,
  };
}

export function ServicesPanel({ userId, status }: { userId: string; status: PanelStatus | null }) {
  const t = useTranslations("next.profile.panels.services");
  const locale = useLocale();
  const moneyLocale = locale === "fr" ? "fr-CA" : "en-CA";
  const apiErrorMessage = useApiErrorMessage();
  const categoryDisplayName = useCategoryDisplayName();

  const { data: offerings = [], isLoading } = useServiceOfferings(userId);
  const { data: allCategories = [] } = useContentCategories();
  const create = useCreateServiceOffering();
  const update = useUpdateServiceOffering();
  const remove = useDeleteServiceOffering();

  /** `null` shows the list; "new" or an offering id opens the editor. */
  const [editing, setEditing] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FormField, string>>>({});
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const mainCategories = useMemo(
    () => allCategories.filter((cat) => cat.level === 1 && cat.parentId === null && cat.isActive),
    [allCategories],
  );
  const nameById = useMemo(
    () => new Map(allCategories.map((cat) => [cat.id, categoryDisplayName(cat.name)])),
    [allCategories, categoryDisplayName],
  );
  const { data: subcategoryData = [] } = useCategoriesByParent(
    values.categoryId || null,
    editing !== null && !!values.categoryId,
  );
  const subcategories = subcategoryData.filter(
    (cat) => cat.level === 2 && cat.parentId === values.categoryId && cat.isActive,
  );

  const money = (amount: number) => formatHourlyRateCurrency(amount, moneyLocale);

  function open(offering: ServiceOffering | null) {
    setValues(offering ? toForm(offering) : EMPTY);
    setErrors({});
    setNote(null);
    setConfirmDelete(null);
    create.reset();
    update.reset();
    setEditing(offering ? offering.id : "new");
  }

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function validate(): Partial<Record<FormField, string>> {
    const found: Partial<Record<FormField, string>> = {};
    if (values.name.trim().length > NAME_MAX) found.name = t("errors.nameMax", { max: NAME_MAX });
    if (!values.categoryId) found.categoryId = t("errors.category");
    if (subcategories.length > 0 && values.subcategoryIds.length === 0) {
      found.subcategoryIds = t("errors.subcategories");
    }
    const description = values.description.trim();
    if (description.length < DESCRIPTION_MIN) {
      found.description = t("errors.descriptionMin", { min: DESCRIPTION_MIN });
    } else if (joinDescription(values.name, description).length > DESCRIPTION_MAX) {
      found.description = t("errors.descriptionMax", { max: DESCRIPTION_MAX });
    }
    const rate = parseAmount(values.rate);
    if (!values.rate.trim() || !Number.isFinite(rate) || rate < RATE_MIN || rate > RATE_MAX) {
      found.rate = t("errors.rate", { min: RATE_MIN, max: RATE_MAX });
    }
    if (values.experience.trim()) {
      const years = Number(values.experience.trim());
      if (!Number.isInteger(years) || years < 0 || years > EXPERIENCE_MAX) {
        found.experience = t("errors.experience", { max: EXPERIENCE_MAX });
      }
    }
    return found;
  }

  async function save() {
    if (create.isPending || update.isPending) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const description = joinDescription(values.name, values.description);
    const data = {
      categoryId: values.categoryId,
      description,
      hourlyRate: Math.round(parseAmount(values.rate) * 100) / 100,
      experienceYears: values.experience.trim() ? Number(values.experience.trim()) : 0,
      subcategoryIds: values.subcategoryIds,
      active: values.active,
    };
    try {
      if (editing && editing !== "new") {
        // The travel area of an offering is left as it is.
        await update.mutateAsync({ offeringId: editing, data });
      } else {
        await create.mutateAsync({
          welperId: userId,
          data: {
            ...data,
            title: values.name.trim() || t("defaultName"),
            serviceAreaOverride: false,
          },
        });
      }
      setEditing(null);
      setNote(t("saved"));
    } catch {
      // Shown from the mutation below.
    }
  }

  const saveError =
    create.error instanceof Error
      ? apiErrorMessage(create.error, "serviceOffering")
      : update.error instanceof Error
        ? apiErrorMessage(update.error, "serviceOffering")
        : null;
  const listError = remove.error instanceof Error ? apiErrorMessage(remove.error) : null;
  const saving = create.isPending || update.isPending;

  /* ---------- editor ---------- */

  if (editing !== null) {
    const rate = parseAmount(values.rate);
    const validRate = Number.isFinite(rate) && rate > 0 ? rate : 0;
    const charge = customerHourlyChargeFromWelperRate(validRate);
    const previewCategory = nameById.get(values.categoryId) ?? null;
    const previewTags = [
      values.name.trim() ? previewCategory : null,
      ...values.subcategoryIds.map((id) => {
        const sub = subcategories.find((cat) => cat.id === id);
        return sub ? categoryDisplayName(sub.name) : null;
      }),
    ].filter((tag): tag is string => !!tag);
    const years = Number(values.experience.trim());
    return (
      <Panel
        Icon={Briefcase}
        title={editing === "new" ? t("newTitle") : t("editTitle")}
        lead={t("editorLead")}
        aside={
          <>
            <span className="nx-panel-kicker">{t("previewTitle")}</span>
            <div className="nx-preview-card" data-muted={!values.active}>
              <span className="nx-preview-title">
                {values.name.trim() || previewCategory || (
                  <span className="nx-preview-empty">{t("previewNameEmpty")}</span>
                )}
              </span>
              {previewTags.length > 0 ? (
                <div className="nx-row nx-gap-2">
                  {previewTags.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </div>
              ) : null}
              <p className="nx-preview-text">
                {values.description.trim() || (
                  <span className="nx-preview-empty">{t("previewDescriptionEmpty")}</span>
                )}
              </p>
              {values.experience.trim() && Number.isInteger(years) && years > 0 ? (
                <span className="nx-small">{t("previewYears", { count: years })}</span>
              ) : null}
              {charge > 0 ? <span className="nx-preview-price">{t("perHour", { rate: money(charge) })}</span> : null}
              {!values.active ? <Badge tone="amber">{t("previewHidden")}</Badge> : null}
            </div>
            <dl className="nx-preview-rows">
              <div data-strong="true">
                <dt>{t("previewYouEarn")}</dt>
                <dd>{validRate > 0 ? t("perHour", { rate: money(validRate) }) : "—"}</dd>
              </div>
              <div>
                <dt>{t("previewCustomerPays")}</dt>
                <dd>{charge > 0 ? t("perHour", { rate: money(charge) }) : "—"}</dd>
              </div>
            </dl>
          </>
        }
        footer={
          <SaveFoot>
            <Btn variant="secondary" disabled={saving} onClick={() => setEditing(null)}>
              {t("cancel")}
            </Btn>
            <Btn onClick={() => void save()} loading={saving} disabled={saving}>
              {t("save")}
            </Btn>
          </SaveFoot>
        }
      >
        {saveError ? (
          <Callout tone="red" role="alert">
            {saveError}
          </Callout>
        ) : null}

        <Field label={t("category")} error={errors.categoryId}>
          {(ids) => (
            <Select
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              value={values.categoryId}
              onChange={(next) => {
                set("categoryId", next);
                setValues((current) => ({ ...current, subcategoryIds: [] }));
              }}
            >
              <option value="">{t("categoryPlaceholder")}</option>
              {mainCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {categoryDisplayName(cat.name)}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {subcategories.length > 0 ? (
          <div className="nx-field">
            <span className="nx-label" id="nx-service-subs">
              {t("subcategories")}
            </span>
            <div role="group" aria-labelledby="nx-service-subs" className="nx-chips">
              {subcategories.map((sub) => {
                const selected = values.subcategoryIds.includes(sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    className="nx-chip"
                    aria-pressed={selected}
                    onClick={() =>
                      set(
                        "subcategoryIds",
                        selected
                          ? values.subcategoryIds.filter((id) => id !== sub.id)
                          : [...values.subcategoryIds, sub.id],
                      )
                    }
                  >
                    {categoryDisplayName(sub.name)}
                  </button>
                );
              })}
            </div>
            {errors.subcategoryIds ? (
              <span className="nx-error" role="alert">
                {errors.subcategoryIds}
              </span>
            ) : null}
          </div>
        ) : null}

        <Field label={t("name")} hint={t("nameHint")} error={errors.name}>
          {(ids) => (
            <Input
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              value={values.name}
              maxLength={NAME_MAX}
              onChange={(event) => set("name", event.target.value)}
              placeholder={t("namePlaceholder")}
            />
          )}
        </Field>

        <Field
          label={t("description")}
          hint={t("descriptionCount", { count: values.description.trim().length, max: DESCRIPTION_MAX })}
          error={errors.description}
        >
          {(ids) => (
            <Textarea
              id={ids.id}
              aria-describedby={ids.describedBy}
              aria-invalid={ids.invalid}
              rows={5}
              value={values.description}
              maxLength={DESCRIPTION_MAX}
              onChange={(event) => set("description", event.target.value)}
              placeholder={t("descriptionPlaceholder")}
            />
          )}
        </Field>

        <FormLine fit>
          <Field
            label={t("rate")}
            hint={charge > 0 ? t("rateHint", { charge: money(charge) }) : t("rateHintEmpty")}
            error={errors.rate}
          >
            {(ids) => (
              <Input
                id={ids.id}
                aria-describedby={ids.describedBy}
                aria-invalid={ids.invalid}
                inputMode="decimal"
                value={values.rate}
                onChange={(event) => set("rate", event.target.value.replace(/[^0-9.,]/g, ""))}
                placeholder="25"
              />
            )}
          </Field>
          <Field label={t("experience")} error={errors.experience}>
            {(ids) => (
              <Input
                id={ids.id}
                aria-describedby={ids.describedBy}
                aria-invalid={ids.invalid}
                inputMode="numeric"
                value={values.experience}
                onChange={(event) => set("experience", event.target.value.replace(/\D/g, ""))}
                placeholder="0"
              />
            )}
          </Field>
        </FormLine>

        <div className="nx-service-toggle">
          <span className="nx-list-row-text">
            <span className="nx-list-row-title">{t("activeTitle")}</span>
            <span className="nx-muted">{t("activeHint")}</span>
          </span>
          <Switch checked={values.active} onChange={(next) => set("active", next)} label={t("activeTitle")} />
        </div>
      </Panel>
    );
  }

  /* ---------- list ---------- */

  return (
    <Panel
      Icon={Briefcase}
      title={t("title")}
      lead={t("lead")}
      status={status}
      footer={
        offerings.length > 0 ? (
          <SaveFoot note={note} tone="good">
            <Btn variant="secondary" onClick={() => open(null)}>
              <Plus size={18} strokeWidth={2} aria-hidden />
              {t("add")}
            </Btn>
          </SaveFoot>
        ) : undefined
      }
    >
      {listError ? (
        <Callout tone="red" role="alert">
          {listError}
        </Callout>
      ) : null}

      {isLoading ? null : offerings.length === 0 ? (
        <div className="nx-service-empty">
          <p className="nx-muted" style={{ margin: 0 }}>
            {t("empty")}
          </p>
          <Btn onClick={() => open(null)}>
            <Plus size={18} strokeWidth={2} aria-hidden />
            {t("addFirst")}
          </Btn>
        </div>
      ) : (
        <ul className="nx-services">
          {offerings.map((offering) => {
            const category =
              nameById.get(offering.categoryId) ??
              (offering.category?.name ? categoryDisplayName(offering.category.name) : null);
            const subs = (offering.subcategoryIds ?? [])
              .map((id) => nameById.get(id))
              .filter((name): name is string => !!name);
            const title = splitDescription(offering.description ?? "").name || category || offering.title;
            const meta = [title === category ? null : category, ...subs].filter(Boolean).join(" · ");
            const rate = Number(offering.hourlyRate);
            const active = Boolean(offering.active);
            return (
              <li key={offering.id} className="nx-service" data-active={active}>
                <div className="nx-service-main">
                  <span className="nx-service-name">{title}</span>
                  {meta ? <span className="nx-muted">{meta}</span> : null}
                </div>
                <div className="nx-service-rate">
                  <span className="nx-service-rate-now">{t("perHour", { rate: money(rate) })}</span>
                  <span className="nx-small">
                    {t("customerPays", { charge: money(customerHourlyChargeFromWelperRate(rate)) })}
                  </span>
                </div>
                <div className="nx-service-controls">
                  <label className="nx-service-switch">
                    <span className="nx-muted">{active ? t("shown") : t("hidden")}</span>
                    <Switch
                      checked={active}
                      disabled={update.isPending}
                      label={t("activeAria", { name: title })}
                      onChange={(next) => {
                        setNote(null);
                        void update
                          .mutateAsync({ offeringId: offering.id, data: { active: next } })
                          .catch(() => {});
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="nx-icon-btn"
                    aria-label={t("editAria", { name: title })}
                    onClick={() => open(offering)}
                  >
                    <Pencil size={18} strokeWidth={2} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="nx-icon-btn"
                    aria-label={t("deleteAria", { name: title })}
                    aria-expanded={confirmDelete === offering.id}
                    onClick={() => setConfirmDelete(confirmDelete === offering.id ? null : offering.id)}
                  >
                    <Trash2 size={18} strokeWidth={2} aria-hidden />
                  </button>
                </div>
                {confirmDelete === offering.id ? (
                  <div className="nx-service-confirm" role="group" aria-label={t("deleteTitle")}>
                    <span>
                      <span className="nx-strong">{t("deleteTitle")}</span>{" "}
                      <span className="nx-muted">{t("deleteBody")}</span>
                    </span>
                    <div className="nx-panel-actions">
                      <Btn
                        size="sm"
                        variant="danger"
                        loading={remove.isPending}
                        disabled={remove.isPending}
                        onClick={() => {
                          setNote(null);
                          void remove
                            .mutateAsync(offering.id)
                            .then(() => {
                              setConfirmDelete(null);
                              setNote(t("deleted"));
                            })
                            .catch(() => {});
                        }}
                      >
                        {t("deleteConfirm")}
                      </Btn>
                      <Btn size="sm" variant="secondary" onClick={() => setConfirmDelete(null)}>
                        {t("deleteCancel")}
                      </Btn>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
