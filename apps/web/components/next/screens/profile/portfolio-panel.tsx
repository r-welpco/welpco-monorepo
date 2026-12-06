"use client";

import { useRef, useState, type DragEvent } from "react";
import { ArrowLeft, ArrowRight, Clock, ImagePlus, Images, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Btn, Callout, Field, Input, Skeleton } from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { ConfirmDialog } from "@/components/next/ui/dialog";
import { Panel, Pill, type PanelTone } from "@/components/next/ui/panel";
import { ApiClientError } from "@/lib/api/client";
import {
  useDeletePortfolioPhoto,
  useMyPortfolio,
  useReorderPortfolio,
  useUpdatePortfolioPhoto,
  useUploadPortfolioPhoto,
} from "@/lib/hooks/use-portfolio";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import {
  ImageDecodeError,
  ImageTooLargeError,
  PORTFOLIO_ACCEPTED_INPUT_TYPES,
  PORTFOLIO_CAPTION_MAX_LENGTH,
  PORTFOLIO_FILE_INPUT_ACCEPT,
  PORTFOLIO_MAX_PHOTOS,
  type PortfolioPhoto,
  type PortfolioUploadStage,
} from "@/lib/services/portfolio-service";

const ANY_OFFERING = "__any__";

const STATUS_TONE: Record<PortfolioPhoto["status"], PanelTone> = {
  approved: "green",
  pending: "amber",
  rejected: "red",
};

interface OfferingOption {
  id: string;
  title: string;
}

function PhotoTile({
  photo,
  index,
  total,
  offeringTitle,
  busy,
  onMove,
  onDelete,
}: {
  photo: PortfolioPhoto;
  index: number;
  total: number;
  offeringTitle: string | null;
  busy: boolean;
  onMove: (photoId: string, direction: -1 | 1) => void;
  onDelete: (photoId: string) => void;
}) {
  const t = useTranslations("dashboard.profile.portfolio");
  const apiErrorMessage = useApiErrorMessage();
  const updatePhoto = useUpdatePortfolioPhoto();
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [captionError, setCaptionError] = useState<string | null>(null);
  const dirty = caption !== (photo.caption ?? "");
  const captionId = `nx-portfolio-caption-${photo.id}`;

  const saveCaption = () => {
    setCaptionError(null);
    void updatePhoto
      .mutateAsync({ photoId: photo.id, data: { caption: caption.trim() } })
      .catch((error: unknown) => setCaptionError(apiErrorMessage(error, "portfolioCaption", t("updateFailed"))));
  };

  const statusLabel =
    photo.status === "approved"
      ? t("statusLive")
      : photo.status === "rejected"
        ? t("statusRejected")
        : t("statusPending");

  return (
    <li className="nx-portfolio-tile" data-status={photo.status}>
      <div className="nx-portfolio-frame">
        {photo.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- the storage host depends on the environment
          <img src={photo.url} alt={photo.caption || t("photoAlt")} loading="lazy" />
        ) : null}
        <span className="nx-portfolio-status">
          <Pill tone={STATUS_TONE[photo.status]}>{statusLabel}</Pill>
        </span>
        <span className="nx-portfolio-order" aria-hidden>
          {index + 1}
        </span>
      </div>

      <div className="nx-portfolio-tools">
        <button
          type="button"
          className="nx-portfolio-tool"
          aria-label={t("moveEarlierAria")}
          disabled={index === 0 || busy}
          onClick={() => onMove(photo.id, -1)}
        >
          <ArrowLeft size={18} aria-hidden />
        </button>
        <button
          type="button"
          className="nx-portfolio-tool"
          aria-label={t("moveLaterAria")}
          disabled={index === total - 1 || busy}
          onClick={() => onMove(photo.id, 1)}
        >
          <ArrowRight size={18} aria-hidden />
        </button>
        <button
          type="button"
          className="nx-portfolio-tool"
          data-tone="danger"
          aria-label={t("deleteAria")}
          onClick={() => onDelete(photo.id)}
        >
          <Trash2 size={18} aria-hidden />
        </button>
      </div>

      {photo.status === "rejected" ? (
        <p className="nx-error">
          {photo.rejectionReason ? t("rejectedReason", { reason: photo.rejectionReason }) : t("rejectedNoReason")}
        </p>
      ) : null}

      {offeringTitle ? <p className="nx-small">{t("shownUnder", { title: offeringTitle })}</p> : null}

      <div className="nx-portfolio-caption">
        <label htmlFor={captionId} className="nx-sr">
          {t("captionLabel")}
        </label>
        <Input
          id={captionId}
          value={caption}
          maxLength={PORTFOLIO_CAPTION_MAX_LENGTH}
          placeholder={t("captionPlaceholder")}
          disabled={updatePhoto.isPending}
          aria-invalid={captionError ? true : undefined}
          aria-describedby={captionError ? `${captionId}-error` : undefined}
          onChange={(event) => setCaption(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && dirty && !updatePhoto.isPending) saveCaption();
          }}
        />
        {dirty ? (
          <Btn variant="tint" size="sm" loading={updatePhoto.isPending} onClick={saveCaption}>
            {updatePhoto.isPending ? t("captionSaving") : t("captionSave")}
          </Btn>
        ) : null}
      </div>
      {captionError ? (
        <span id={`${captionId}-error`} className="nx-error" role="alert">
          {captionError}
        </span>
      ) : null}
    </li>
  );
}

/**
 * Work photos shown on the public profile. Same rules as before: photos are
 * re-encoded in the browser (location data removed), reviewed before they go
 * live, capped in number, and can be tied to one service when added.
 */
export function PortfolioPanel({ title, offerings }: { title: string; offerings: OfferingOption[] }) {
  const t = useTranslations("dashboard.profile.portfolio");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: photos, isLoading, isError } = useMyPortfolio();
  const uploadPhoto = useUploadPortfolioPhoto();
  const deletePhoto = useDeletePortfolioPhoto();
  const reorder = useReorderPortfolio();

  const [uploadStage, setUploadStage] = useState<PortfolioUploadStage | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [offeringId, setOfferingId] = useState(ANY_OFFERING);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const sorted = [...(photos ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const count = sorted.length;
  const atCap = count >= PORTFOLIO_MAX_PHOTOS;
  const uploading = uploadPhoto.isPending;
  const canAdd = !uploading && !atCap;
  const offeringTitleById = new Map(offerings.map((offering) => [offering.id, offering.title]));

  const uploadErrorMessage = (err: unknown): string => {
    if (err instanceof ImageDecodeError) return t("errors.decodeFailed");
    if (err instanceof ImageTooLargeError) return t("errors.tooLarge");
    if (err instanceof ApiClientError) {
      if (err.code === "PORTFOLIO_LIMIT_REACHED" || err.statusCode === 409) {
        return t("limitReached", { max: PORTFOLIO_MAX_PHOTOS });
      }
      if (err.statusCode === 503) return t("errors.storageUnavailable");
    }
    return t("errors.uploadFailed");
  };

  const pick = (file: File | null) => {
    if (!file || !canAdd) return;
    setUploadError(null);
    const type = file.type === "image/jpg" ? "image/jpeg" : file.type;
    if (!(PORTFOLIO_ACCEPTED_INPUT_TYPES as readonly string[]).includes(type)) {
      setUploadError(t("errors.decodeFailed"));
      return;
    }
    void uploadPhoto
      .mutateAsync({
        file,
        offeringId: offeringId === ANY_OFFERING ? undefined : offeringId,
        onStage: setUploadStage,
      })
      .catch((err: unknown) => setUploadError(uploadErrorMessage(err)))
      .finally(() => setUploadStage(null));
  };

  const move = (photoId: string, direction: -1 | 1) => {
    const ids = sorted.map((photo) => photo.id);
    const from = ids.indexOf(photoId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    setActionError(null);
    void reorder.mutateAsync(ids).catch(() => setActionError(t("updateFailed")));
  };

  const confirmDelete = () => {
    if (!pendingDeleteId) return;
    setActionError(null);
    void deletePhoto
      .mutateAsync(pendingDeleteId)
      .then(() => setPendingDeleteId(null))
      .catch(() => {
        setPendingDeleteId(null);
        setActionError(t("deleteFailed"));
      });
  };

  const stageLabel =
    uploadStage === "processing"
      ? t("stageProcessing")
      : uploadStage === "saving"
        ? t("stageSaving")
        : t("stageUploading");

  const dropProps = {
    onDragOver: (event: DragEvent) => {
      if (!canAdd) return;
      event.preventDefault();
      setDragOver(true);
    },
    onDragLeave: () => setDragOver(false),
    onDrop: (event: DragEvent) => {
      if (!canAdd) return;
      event.preventDefault();
      setDragOver(false);
      pick(event.dataTransfer.files?.[0] ?? null);
    },
  };

  return (
    <Panel
      Icon={Images}
      title={title}
      lead={t("subtitle")}
      status={
        isLoading || isError
          ? null
          : { tone: count > 0 ? "green" : "gray", label: t("photoCount", { count, max: PORTFOLIO_MAX_PHOTOS }) }
      }
    >
      <p className="nx-portfolio-note">
        <Clock size={16} aria-hidden />
        <span>{t("reviewNote")}</span>
      </p>

      {isError ? (
        <Callout tone="red" role="alert">
          {t("loadError")}
        </Callout>
      ) : null}

      <div className="nx-portfolio-add">
        {offerings.length > 0 ? (
          <Field label={t("offeringLabel")} flex="0 1 280px">
            {(ids) => (
              <Select
                id={ids.id}
                value={offeringId}
                disabled={uploading}
                onChange={(next) => setOfferingId(next)}
              >
                <option value={ANY_OFFERING}>{t("offeringAny")}</option>
                {offerings.map((offering) => (
                  <option key={offering.id} value={offering.id}>
                    {offering.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        <Btn loading={uploading} disabled={!canAdd} onClick={() => fileInputRef.current?.click()}>
          {uploading ? null : <ImagePlus size={18} strokeWidth={2} aria-hidden />}
          {uploading ? stageLabel : t("addPhoto")}
        </Btn>
        <input
          ref={fileInputRef}
          type="file"
          accept={PORTFOLIO_FILE_INPUT_ACCEPT}
          hidden
          onChange={(event) => {
            pick(event.target.files?.[0] ?? null);
            // Lets the same file be picked again after an error.
            event.target.value = "";
          }}
        />
      </div>
      <p className="nx-small">
        {t("acceptHint")} {t("heicHint")}
      </p>

      {atCap ? <Callout tone="amber">{t("limitReached", { max: PORTFOLIO_MAX_PHOTOS })}</Callout> : null}
      {uploadError ? (
        <Callout tone="red" role="alert">
          {uploadError}
        </Callout>
      ) : null}
      {actionError ? (
        <Callout tone="red" role="alert">
          {actionError}
        </Callout>
      ) : null}

      {isLoading ? (
        <div className="nx-portfolio-grid" role="status" aria-busy="true">
          {[1, 2, 3].map((key) => (
            <Skeleton key={key} height="auto" style={{ aspectRatio: "1 / 1", borderRadius: 16 }} />
          ))}
        </div>
      ) : count === 0 && !isError ? (
        <button
          type="button"
          className="nx-portfolio-empty"
          data-over={dragOver || undefined}
          disabled={!canAdd}
          onClick={() => fileInputRef.current?.click()}
          {...dropProps}
        >
          <span className="nx-portfolio-empty-icon" aria-hidden>
            <ImagePlus size={28} strokeWidth={1.8} />
          </span>
          <span className="nx-strong">{t("emptyTitle")}</span>
          <span className="nx-muted">{t("emptyDescription")}</span>
        </button>
      ) : (
        <ul className="nx-portfolio-grid" data-over={dragOver || undefined} {...dropProps}>
          {sorted.map((photo, index) => (
            <PhotoTile
              key={photo.id}
              photo={photo}
              index={index}
              total={count}
              offeringTitle={photo.offeringId ? (offeringTitleById.get(photo.offeringId) ?? null) : null}
              busy={reorder.isPending}
              onMove={move}
              onDelete={setPendingDeleteId}
            />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null);
        }}
        title={t("deleteTitle")}
        description={t("deleteDescription")}
        confirmLabel={t("deleteConfirm")}
        cancelLabel={t("deleteCancel")}
        variant="danger"
        pending={deletePhoto.isPending}
        onConfirm={confirmDelete}
      />
    </Panel>
  );
}
