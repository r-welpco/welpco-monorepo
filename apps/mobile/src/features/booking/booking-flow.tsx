import { createContext, use, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from "react";
import type { PublicServiceOffering, PublicWelperProfile } from "@welpco/api-client";
import { publicWelperDisplayName } from "@welpco/domain";
import { useBookingWelper, useServiceQuestions } from "@/data/booking-create";
import { bookingDraftReducer, draftDurationMinutes, EMPTY_DRAFT, isDraftDirty, type BookingDraft, type DraftAction } from "./draft";
import { computePriceSummary, type PriceSummary } from "./pricing";
import { autoCategoryFor, autoOfferingFor, categoryOptionsFor, type CategoryOption } from "./service-step";
import { useBookingPromo, type BookingPromo } from "./use-booking-promo";

interface BookingFlowValue {
  draft: BookingDraft;
  dispatch: Dispatch<DraftAction>;
  welperQuery: ReturnType<typeof useBookingWelper>;
  welper: PublicWelperProfile | undefined;
  welperName: string;
  offering: PublicServiceOffering | null;
  categoryOptions: CategoryOption[];
  questionsQuery: ReturnType<typeof useServiceQuestions>;
  durationMinutes: number | null;
  /** Null until an offering is chosen. */
  price: PriceSummary | null;
  promo: BookingPromo;
  /** Something would be lost by closing. */
  dirty: boolean;
  /** Close the whole flow (asks first when `dirty`). */
  close: () => void;
}

const BookingFlowContext = createContext<BookingFlowValue | null>(null);

export function useBookingFlow(): BookingFlowValue {
  const value = use(BookingFlowContext);
  if (!value) throw new Error("useBookingFlow must be used inside BookingFlowProvider");
  return value;
}

/**
 * One booking draft per modal: the steps read and update it, and the
 * welper, questions and promo preview are loaded once for all of them.
 */
export function BookingFlowProvider({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const [draft, dispatch] = useReducer(bookingDraftReducer, EMPTY_DRAFT);
  const welperQuery = useBookingWelper(draft.welperId);
  const welper = welperQuery.data;
  const offerings = welper?.serviceOfferings;

  const offering = useMemo(
    () => offerings?.find((o) => o.id === draft.offeringId) ?? null,
    [draft.offeringId, offerings],
  );
  const categoryOptions = useMemo(() => categoryOptionsFor(offering), [offering]);

  // Preselect what has only one answer (or drop a preselected offering the welper no longer has).
  useEffect(() => {
    if (!offerings) return;
    const next = autoOfferingFor(offerings, draft.offeringId);
    if (next !== draft.offeringId) dispatch({ type: "selectOffering", offeringId: next, auto: true });
  }, [draft.offeringId, offerings]);

  useEffect(() => {
    if (!offering) return;
    const next = autoCategoryFor(offering, draft.categoryId);
    if (next !== draft.categoryId) dispatch({ type: "selectCategory", categoryId: next, auto: true });
  }, [draft.categoryId, offering]);

  const questionsQuery = useServiceQuestions(categoryOptions.some((option) => option.id === draft.categoryId) ? draft.categoryId : null);
  const durationMinutes = draftDurationMinutes(draft);
  const promo = useBookingPromo(draft.offeringId, durationMinutes);

  const price = useMemo(
    () =>
      offering
        ? computePriceSummary({
            hourlyRate: offering.hourlyRate,
            durationMinutes,
            promo: promo.active?.estimated ?? null,
          })
        : null,
    [durationMinutes, offering, promo.active?.estimated],
  );

  const value: BookingFlowValue = {
    draft,
    dispatch,
    welperQuery,
    welper,
    welperName: publicWelperDisplayName(welper, ""),
    offering,
    categoryOptions,
    questionsQuery,
    durationMinutes,
    price,
    promo,
    dirty: isDraftDirty(draft, promo.code),
    close: onClose,
  };

  return <BookingFlowContext value={value}>{children}</BookingFlowContext>;
}
