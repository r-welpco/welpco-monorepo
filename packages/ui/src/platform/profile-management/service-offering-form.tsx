"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Card } from "@welpco/ui/card";
import { Button } from "@welpco/ui/button";
import { TextField } from "@welpco/ui/text-field";
import { TextArea } from "@welpco/ui/text-area";
import { Box } from "@welpco/ui/box";
import { Flex } from "@welpco/ui/flex";
import { Heading } from "@welpco/ui/heading";
import { Text } from "@welpco/ui/text";
import { Callout } from "@welpco/ui/callout";
import { Switch } from "@welpco/ui/switch";
import { Checkbox } from "@welpco/ui/checkbox";
import { Select, SelectTrigger, SelectContent, SelectItem } from "@welpco/ui/select";
import { FORM_SPACING, SEMANTIC_COLOR } from "@welpco/ui/tokens";
import { useForm, Controller } from "react-hook-form";
import type { Resolver } from "react-hook-form";
import { ServiceAreaSelector, type ServiceArea } from "./service-area-selector";
import { resolveServiceAreaRadiusKm } from "./service-area-utils";
import { useEffect, useMemo } from "react";
import {
  createServiceOfferingSchema,
  defaultCategories,
  type ServiceOfferingValidationLabels,
  type ServiceOfferingValues,
} from "./service-offering-schema";
import { WelperRateCustomerChargeHint } from "./welper-rate-customer-charge-hint";
import type { AddressInputLabels } from "./address-input";
import type { ServiceAreaSelectorLabels } from "./service-area-selector";

// Re-export for consumers that import the type from this module
export type { ServiceOfferingValues } from "./service-offering-schema";

export type ServiceOfferingFormLabels = {
  pageTitle: string;
  pageDescription: string;
  title: string;
  titlePlaceholder: string;
  category: string;
  subcategories: string;
  subcategoriesHint: string;
  hourlyRate: string;
  /** Shown under the rate field — welper sets y, customers are charged x = y × 1.25. */
  customerChargeHint?: (formattedCustomerCharge: string) => string;
  experienceYears: string;
  description: string;
  descriptionPlaceholder: string;
  serviceArea: string;
  serviceAreaOverrideHint: string;
  usingDefaultServiceArea: (km: number, city: string) => string;
  activeStatus: string;
  activeStatusHint: string;
  save: string;
  saving: string;
  validation?: ServiceOfferingValidationLabels;
  serviceAreaSelector?: ServiceAreaSelectorLabels;
  serviceAreaAddress?: AddressInputLabels;
  serviceAreaProvinceLabels?: Record<string, string>;
};

export interface ServiceOfferingFormProps {
  defaultValues?: Partial<ServiceOfferingValues>;
  loading?: boolean;
  error?: string;
  onSubmit?: (values: ServiceOfferingValues) => void | Promise<void>;
  serviceCategories?: Array<{ id: string; name: string; children?: Array<{ id: string; name: string }> }>;
  subcategories?: Array<{ id: string; name: string }>;
  /** Maps canonical English category names to the active locale (from host i18n). */
  getCategoryDisplayName?: (englishName: string) => string;
  onCategoryChange?: (categoryId: string) => void;
  defaultServiceArea?: ServiceArea;
  inDialog?: boolean;
  labels?: ServiceOfferingFormLabels;
}

// --- Section components ---

function TitleField({
  form,
  loading,
  labels,
}: {
  form: ReturnType<typeof useForm<ServiceOfferingValues>>;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
}) {
  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Text as="label" size="2" weight="medium" htmlFor="service-title" mb={FORM_SPACING.labelGap}>
        {labels?.title ?? "Title"}
        <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
      </Text>
      <TextField.Root
        id="service-title"
        placeholder={labels?.titlePlaceholder ?? "Premium home cleaning"}
        size="2"
        disabled={loading}
        aria-required="true"
        aria-invalid={form.formState.errors.title ? "true" : undefined}
        aria-describedby={form.formState.errors.title ? "service-title-error" : undefined}
        {...form.register("title")}
      />
      {form.formState.errors.title && (
        <Text id="service-title-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>{form.formState.errors.title.message}</Text>
      )}
    </Box>
  );
}

function CategoryField({
  form,
  serviceCategories,
  loading,
  labels,
  getCategoryDisplayName,
}: {
  form: ReturnType<typeof useForm<ServiceOfferingValues>>;
  serviceCategories: Array<{ id: string; name: string }>;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
  getCategoryDisplayName?: (englishName: string) => string;
}) {
  const displayName = getCategoryDisplayName ?? ((n: string) => n);
  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Text
        as="label"
        size="2"
        weight="medium"
        id="service-category-label"
        mb={FORM_SPACING.labelGap}
        style={{ display: "block" }}
      >
        {labels?.category ?? "Category"}
        <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
      </Text>
      <Select
        value={form.watch("category")}
        onValueChange={(value) => form.setValue("category", value)}
        disabled={loading}
      >
        <SelectTrigger
          id="service-category"
          aria-labelledby="service-category-label"
          aria-invalid={form.formState.errors.category ? "true" : undefined}
          aria-describedby={form.formState.errors.category ? "service-category-error" : undefined}
          style={{ width: "100%" }}
        />
        <SelectContent>
          {serviceCategories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {displayName(category.name)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {form.formState.errors.category && (
        <Text id="service-category-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>{form.formState.errors.category.message}</Text>
      )}
    </Box>
  );
}

function SubcategoriesField({
  subcategories,
  selectedSubcategories,
  onToggle,
  loading,
  labels,
  getCategoryDisplayName,
  errorMessage,
}: {
  subcategories: Array<{ id: string; name: string }>;
  selectedSubcategories: string[];
  onToggle: (id: string, checked: boolean | string) => void;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
  getCategoryDisplayName?: (englishName: string) => string;
  errorMessage?: string;
}) {
  const displayName = getCategoryDisplayName ?? ((n: string) => n);
  if (subcategories.length === 0) return null;
  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Text as="label" size="2" weight="medium" mb={FORM_SPACING.labelGap} style={{ display: "block" }}>
        {labels?.subcategories ?? "Subcategories"}
        <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">
          *
        </Text>
      </Text>
      <Text
        as="p"
        size="1"
        color="gray"
        mb={FORM_SPACING.helperGap}
        style={{ display: "block", lineHeight: 1.5 }}
      >
        {labels?.subcategoriesHint ??
          "Select one or more subcategories that apply to this offering."}
      </Text>
      <Flex direction="column" gap="2">
        {subcategories.map((sub) => (
          <Flex key={sub.id} align="center" gap="3">
            <Checkbox
              id={`subcategory-${sub.id}`}
              checked={selectedSubcategories.includes(sub.id)}
              onCheckedChange={(checked) => onToggle(sub.id, checked as boolean | string)}
              disabled={loading}
              size="2"
            />
            <Text as="label" size="2" htmlFor={`subcategory-${sub.id}`}>
              {displayName(sub.name)}
            </Text>
          </Flex>
        ))}
      </Flex>
      {errorMessage ? (
        <Text size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>
          {errorMessage}
        </Text>
      ) : null}
    </Box>
  );
}

function RateAndExperienceFields({
  form,
  loading,
  labels,
}: {
  form: ReturnType<typeof useForm<ServiceOfferingValues>>;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
}) {
  const welperRate = form.watch("hourlyRate");

  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Flex gap="3" direction={{ initial: "column", sm: "row" }}>
        <Box style={{ flex: 1 }}>
          <Text as="label" size="2" weight="medium" htmlFor="service-rate" mb={FORM_SPACING.labelGap}>
            {labels?.hourlyRate ?? "Your hourly rate ($)"}
            <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
          </Text>
          <TextField.Root
            id="service-rate"
            type="number"
            min={0}
            step="1"
            size="2"
            disabled={loading}
            aria-required="true"
            aria-invalid={form.formState.errors.hourlyRate ? "true" : undefined}
            aria-describedby={form.formState.errors.hourlyRate ? "service-rate-error" : undefined}
            {...form.register("hourlyRate", { valueAsNumber: true })}
          />
          {form.formState.errors.hourlyRate && (
            <Text id="service-rate-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>{form.formState.errors.hourlyRate.message}</Text>
          )}
          <WelperRateCustomerChargeHint
            welperRate={welperRate}
            formatMessage={labels?.customerChargeHint}
          />
        </Box>
        <Box style={{ flex: 1 }}>
          <Text as="label" size="2" weight="medium" htmlFor="service-experience" mb={FORM_SPACING.labelGap}>
            {labels?.experienceYears ?? "Experience (years)"}
            <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
          </Text>
          <TextField.Root
            id="service-experience"
            type="number"
            min={0}
            max={50}
            size="2"
            disabled={loading}
            aria-required="true"
            aria-invalid={form.formState.errors.experienceYears ? "true" : undefined}
            aria-describedby={form.formState.errors.experienceYears ? "service-experience-error" : undefined}
            {...form.register("experienceYears", { valueAsNumber: true })}
          />
          {form.formState.errors.experienceYears && (
            <Text id="service-experience-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>{form.formState.errors.experienceYears.message}</Text>
          )}
        </Box>
      </Flex>
    </Box>
  );
}

function DescriptionField({
  form,
  loading,
  labels,
}: {
  form: ReturnType<typeof useForm<ServiceOfferingValues>>;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
}) {
  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Text as="label" size="2" weight="medium" htmlFor="service-desc" mb={FORM_SPACING.labelGap}>
        {labels?.description ?? "Description"}
        <Text as="span" color={SEMANTIC_COLOR.danger} ml="1" aria-hidden="true">*</Text>
      </Text>
      <TextArea
        id="service-desc"
        rows={5}
        placeholder={
          labels?.descriptionPlaceholder ??
          "Explain what clients can expect, what's included, and any preparation needed."
        }
        size="2"
        disabled={loading}
        aria-required="true"
        aria-invalid={form.formState.errors.description ? "true" : undefined}
        aria-describedby={form.formState.errors.description ? "service-desc-error" : undefined}
        {...form.register("description")}
      />
      {form.formState.errors.description && (
        <Text id="service-desc-error" size="1" role="alert" color={SEMANTIC_COLOR.danger} mt={FORM_SPACING.helperGap}>{form.formState.errors.description.message}</Text>
      )}
    </Box>
  );
}

function ServiceAreaField({
  form,
  defaultServiceArea,
  loading,
  labels,
  selectorLabels,
  addressLabels,
  provinceLabels,
}: {
  form: ReturnType<typeof useForm<ServiceOfferingValues>>;
  defaultServiceArea: ServiceArea;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
  selectorLabels?: ServiceAreaSelectorLabels;
  addressLabels?: AddressInputLabels;
  provinceLabels?: Record<string, string>;
}) {
  const useOverride = form.watch("serviceAreaOverride");
  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Flex direction="column" gap="2">
        <Flex align="center" justify="between">
          <Text as="label" size="2" weight="medium" id="so-service-area-label">
            {labels?.serviceArea ?? "Service area"}
          </Text>
          <Controller
            name="serviceAreaOverride"
            control={form.control}
            render={({ field }) => (
              <Switch
                aria-labelledby="so-service-area-label"
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={loading}
              />
            )}
          />
        </Flex>
        <Text size="1" color="gray">
          {labels?.serviceAreaOverrideHint ?? "Override default service area for this offering"}
        </Text>
      </Flex>
      {useOverride && (
        <Box mt="3">
          <Controller
            name="serviceArea"
            control={form.control}
            render={({ field }) => (
              <ServiceAreaSelector
                defaultArea={field.value}
                onSave={field.onChange}
                showSaveButton={false}
                loading={loading}
                allowOverride={true}
                defaultServiceArea={defaultServiceArea}
                selectorLabels={selectorLabels}
                addressLabels={addressLabels}
                provinceLabels={provinceLabels}
                showAddressCountry={false}
              />
            )}
          />
        </Box>
      )}
      {!useOverride && (
        <Callout.Root color={SEMANTIC_COLOR.success} variant="soft" mt="2">
          <Callout.Text>
            {labels?.usingDefaultServiceArea
              ? labels.usingDefaultServiceArea(
                  resolveServiceAreaRadiusKm(defaultServiceArea),
                  defaultServiceArea.centerAddress?.city || "your location",
                )
              : `Using default service area: ${resolveServiceAreaRadiusKm(defaultServiceArea)} km from ${defaultServiceArea.centerAddress?.city || "your location"}`}
          </Callout.Text>
        </Callout.Root>
      )}
    </Box>
  );
}

function ActiveStatusField({
  form,
  loading,
  labels,
}: {
  form: ReturnType<typeof useForm<ServiceOfferingValues>>;
  loading?: boolean;
  labels?: ServiceOfferingFormLabels;
}) {
  return (
    <Box mb={FORM_SPACING.fieldGap}>
      <Flex direction="column" gap="2">
        <Flex align="center" justify="between">
          <Text as="label" size="2" weight="medium" id="so-active-label">
            {labels?.activeStatus ?? "Active status"}
          </Text>
          <Controller
            name="active"
            control={form.control}
            render={({ field }) => (
              <Switch
                aria-labelledby="so-active-label"
                checked={field.value}
                onCheckedChange={field.onChange}
                disabled={loading}
              />
            )}
          />
        </Flex>
        <Text size="1" color="gray">
          {labels?.activeStatusHint ??
            "Active offerings appear in search results. Inactive offerings are hidden."}
        </Text>
      </Flex>
    </Box>
  );
}

// --- Main form ---

export function ServiceOfferingForm({
  defaultValues,
  loading,
  error,
  onSubmit,
  serviceCategories = defaultCategories,
  subcategories = [],
  getCategoryDisplayName,
  onCategoryChange,
  defaultServiceArea,
  inDialog = false,
  labels,
}: ServiceOfferingFormProps) {
  const validationKey = JSON.stringify({
    validation: labels?.validation,
    requireSubcategories: subcategories.length > 0,
  });
  const offeringSchema = useMemo(
    () =>
      createServiceOfferingSchema(labels?.validation, {
        requireSubcategories: subcategories.length > 0,
      }),
    [validationKey],
  );

  const form = useForm<ServiceOfferingValues>({
    // Field values are typed as the parsed output (the schema coerces numbers
    // and defaults the street line), as they were before Zod 4's input types.
    resolver: zodResolver(offeringSchema) as Resolver<ServiceOfferingValues>,
    defaultValues: {
      title: "",
      category: serviceCategories[0]?.id || "",
      subcategories: [],
      hourlyRate: 60,
      experienceYears: 1,
      description: "",
      serviceAreaOverride: false,
      serviceArea: undefined,
      active: true,
      ...defaultValues,
    },
  });

  const selectedCategory = form.watch("category");
  const selectedSubcategories = form.watch("subcategories") || [];

  useEffect(() => {
    if (defaultValues) {
      form.reset({
        title: defaultValues.title || "",
        category: defaultValues.category || serviceCategories[0]?.id || "",
        subcategories: defaultValues.subcategories || [],
        hourlyRate: defaultValues.hourlyRate ?? 60,
        experienceYears: defaultValues.experienceYears ?? 1,
        description: defaultValues.description || "",
        serviceAreaOverride: defaultValues.serviceAreaOverride ?? false,
        serviceArea: defaultValues.serviceArea,
        active: defaultValues.active ?? true,
      });
    }
  }, [defaultValues, form, serviceCategories]);

  useEffect(() => {
    if (selectedCategory && onCategoryChange) {
      onCategoryChange(selectedCategory);
      if (!defaultValues?.subcategories?.length) {
        form.setValue("subcategories", []);
      }
    }
  }, [selectedCategory, onCategoryChange, form, defaultValues]);

  const handleSubmit = form.handleSubmit(async (values) => {
    await onSubmit?.(values);
  });

  const handleSubcategoryToggle = (subcategoryId: string, checked: boolean | string) => {
    const isChecked = checked === true || checked === "indeterminate";
    const updated = isChecked
      ? [...selectedSubcategories, subcategoryId]
      : selectedSubcategories.filter((id) => id !== subcategoryId);
    form.setValue("subcategories", updated, { shouldValidate: true, shouldDirty: true });
  };

  const formContent = (
    <Flex direction="column" gap="5">
      {!inDialog && (
        <Box>
          <Heading size="6" trim="start" mb={FORM_SPACING.titleGap}>
            {labels?.pageTitle ?? "Service offering"}
          </Heading>
          <Text size="2" color="gray">
            {labels?.pageDescription ?? "Describe what you provide and your standard rates."}
          </Text>
        </Box>
      )}

      {error && (
        <Callout.Root color={SEMANTIC_COLOR.danger} variant="surface">
          <Callout.Text>{error}</Callout.Text>
        </Callout.Root>
      )}

      <form onSubmit={handleSubmit}>
        <TitleField form={form} loading={loading} labels={labels} />
        <CategoryField
          form={form}
          serviceCategories={serviceCategories}
          loading={loading}
          labels={labels}
          getCategoryDisplayName={getCategoryDisplayName}
        />
        <SubcategoriesField
          subcategories={subcategories}
          selectedSubcategories={selectedSubcategories}
          onToggle={handleSubcategoryToggle}
          loading={loading}
          labels={labels}
          getCategoryDisplayName={getCategoryDisplayName}
          errorMessage={form.formState.errors.subcategories?.message}
        />
        <RateAndExperienceFields form={form} loading={loading} labels={labels} />
        <DescriptionField form={form} loading={loading} labels={labels} />
        {defaultServiceArea && (
          <ServiceAreaField
            form={form}
            defaultServiceArea={defaultServiceArea}
            loading={loading}
            labels={labels}
            selectorLabels={labels?.serviceAreaSelector}
            addressLabels={labels?.serviceAreaAddress}
            provinceLabels={labels?.serviceAreaProvinceLabels}
          />
        )}
        <ActiveStatusField form={form} loading={loading} labels={labels} />

        <Button type="submit" size="2" color={SEMANTIC_COLOR.primary} disabled={loading} mt={FORM_SPACING.submitGap}>
          {loading ? (labels?.saving ?? "Saving...") : (labels?.save ?? "Save offering")}
        </Button>
      </form>
    </Flex>
  );

  if (inDialog) return formContent;

  return (
    <Card size="4" variant="surface" style={{ width: "100%", maxWidth: "720px", minWidth: 0 }}>
      {formContent}
    </Card>
  );
}
