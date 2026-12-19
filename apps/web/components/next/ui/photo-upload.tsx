"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, Minus, Plus } from "lucide-react";
import type { ProfilePhotoUploadLabels } from "@welpco/ui/platform/profile-management";

import { Btn, Callout, initialsOf } from "@/components/next/ui";
import { Dialog } from "@/components/next/ui/dialog";

import "./photo-upload.css";

const ACCEPTED = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_SIZE_MB = 5;
const MIN_EDGE = 200;
const OUTPUT_EDGE = 1024;
const OUTPUT_QUALITY = 0.82;
const ZOOM_MIN = 1;
const ZOOM_MAX = 3;

function fill(template: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce(
    (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = src;
  });
}

interface CropView {
  /** Natural size of the picked image. */
  width: number;
  height: number;
  /** Edge of the square stage on screen. */
  stage: number;
}

interface CropState {
  zoom: number;
  /** Offset of the image centre from the stage centre, in screen pixels. */
  x: number;
  y: number;
}

/** Scale that makes the image just cover the stage. */
function coverScale(view: CropView): number {
  return Math.max(view.stage / view.width, view.stage / view.height);
}

/** Keep the image covering the whole stage. */
function settle(view: CropView, next: CropState): CropState {
  const zoom = clamp(next.zoom, ZOOM_MIN, ZOOM_MAX);
  const scale = coverScale(view) * zoom;
  const maxX = Math.max(0, (view.width * scale - view.stage) / 2);
  const maxY = Math.max(0, (view.height * scale - view.stage) / 2);
  return { zoom, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) };
}

/** The square of the picked image under the stage → a JPEG file. */
async function cropToFile(src: string, view: CropView, crop: CropState): Promise<File> {
  const image = await loadImage(src);
  const scale = coverScale(view) * crop.zoom;
  const edge = view.stage / scale;
  const left = (view.width - edge) / 2 - crop.x / scale;
  const top = (view.height - edge) / 2 - crop.y / scale;
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_EDGE;
  canvas.height = OUTPUT_EDGE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.drawImage(image, left, top, edge, edge, 0, 0, OUTPUT_EDGE, OUTPUT_EDGE);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", OUTPUT_QUALITY),
  );
  if (!blob) throw new Error("blob");
  return new File([blob], "profile-photo.jpg", { type: "image/jpeg", lastModified: Date.now() });
}

function CropDialog({
  src,
  labels,
  busy,
  error,
  onCancel,
  onSave,
}: {
  src: string;
  labels: ProfilePhotoUploadLabels["crop"];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (file: File) => void;
}) {
  const zoomId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<CropView | null>(null);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  // The stage follows the dialog width (phone rotation, window resize).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => {
      setView((current) => (current ? { ...current, stage: stage.clientWidth } : current));
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const shown = view ? settle(view, crop) : crop;
  const scale = view ? coverScale(view) * shown.zoom : 1;

  function update(change: (current: CropState) => CropState) {
    if (!view || busy) return;
    setCrop((current) => settle(view, change(settle(view, current))));
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: shown.zoom };
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const start = pinch.current;
      if (start.distance > 0) {
        update((current) => ({ ...current, zoom: start.zoom * (distance / start.distance) }));
      }
      return;
    }
    update((current) => ({
      ...current,
      x: current.x + point.x - previous.x,
      y: current.y + point.y - previous.y,
    }));
  }

  function onPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      update((current) => ({ ...current, x: current.x + move[0], y: current.y + move[1] }));
    } else if (event.key === "+" || event.key === "=") {
      update((current) => ({ ...current, zoom: current.zoom + 0.1 }));
    } else if (event.key === "-") {
      update((current) => ({ ...current, zoom: current.zoom - 0.1 }));
    }
  }

  async function save() {
    if (!view || busy) return;
    onSave(await cropToFile(src, view, shown));
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={labels.title}
      description={labels.description}
      busy={busy}
      footer={
        <>
          <Btn variant="secondary" disabled={busy} onClick={onCancel}>
            {labels.cancel}
          </Btn>
          <Btn loading={busy} disabled={!view} onClick={() => void save()}>
            {labels.save}
          </Btn>
        </>
      }
    >
      {error ? (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      ) : null}
      <div
        ref={stageRef}
        className="nx-crop-stage"
        tabIndex={0}
        role="group"
        aria-label={labels.title}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
        onWheel={(event) =>
          update((current) => ({ ...current, zoom: current.zoom - event.deltaY * 0.002 }))
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local blob being cropped */}
        <img
          src={src}
          alt=""
          draggable={false}
          className="nx-crop-image"
          onLoad={(event) => {
            const image = event.currentTarget;
            setView({
              width: image.naturalWidth,
              height: image.naturalHeight,
              stage: stageRef.current?.clientWidth ?? 320,
            });
          }}
          style={
            view
              ? {
                  width: view.width * scale,
                  height: view.height * scale,
                  transform: `translate(calc(-50% + ${shown.x}px), calc(-50% + ${shown.y}px))`,
                }
              : { visibility: "hidden" }
          }
        />
        <span className="nx-crop-mask" aria-hidden />
      </div>
      <div className="nx-crop-zoom">
        <button
          type="button"
          className="nx-icon-btn"
          aria-hidden
          tabIndex={-1}
          disabled={busy}
          onClick={() => update((current) => ({ ...current, zoom: current.zoom - 0.25 }))}
        >
          <Minus size={18} />
        </button>
        <label htmlFor={zoomId} className="nx-sr">
          {labels.zoom}
        </label>
        <input
          id={zoomId}
          type="range"
          className="nx-crop-range"
          min={ZOOM_MIN}
          max={ZOOM_MAX}
          step={0.05}
          value={shown.zoom}
          disabled={busy || !view}
          onChange={(event) =>
            update((current) => ({ ...current, zoom: Number(event.target.value) }))
          }
        />
        <button
          type="button"
          className="nx-icon-btn"
          aria-hidden
          tabIndex={-1}
          disabled={busy}
          onClick={() => update((current) => ({ ...current, zoom: current.zoom + 0.25 }))}
        >
          <Plus size={18} />
        </button>
      </div>
    </Dialog>
  );
}

/**
 * Profile photo: the current picture, one button to pick a new one, and a
 * crop step before it is uploaded. Same file rules as the classic uploader.
 */
export function ProfilePhoto({
  photoUrl,
  name,
  description,
  labels,
  onUpload,
  onRemove,
}: {
  photoUrl: string | null;
  name: string;
  description: string;
  labels: ProfilePhotoUploadLabels;
  onUpload: (file: File) => Promise<void>;
  /** Leave out while a photo is required. */
  onRemove?: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropError, setCropError] = useState<string | null>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);

  const formats = [...new Set(ACCEPTED.map((type) => type.split("/")[1]!.toUpperCase()))].join(", ");
  const showPhoto = photoUrl && photoUrl !== brokenUrl;

  function closeCrop() {
    setCropSrc((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
    setCropError(null);
  }

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    setError(null);
    if (!ACCEPTED.includes(file.type)) {
      setError(fill(labels.errors.invalidFormat, { formats }));
      return;
    }
    if (file.size / (1024 * 1024) > MAX_SIZE_MB) {
      setError(fill(labels.errors.fileTooLarge, { maxSizeMB: MAX_SIZE_MB }));
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      if (image.naturalWidth < MIN_EDGE || image.naturalHeight < MIN_EDGE) {
        URL.revokeObjectURL(url);
        setError(fill(labels.errors.imageTooSmall, { minWidth: MIN_EDGE, minHeight: MIN_EDGE }));
        return;
      }
    } catch {
      URL.revokeObjectURL(url);
      setError(labels.errors.invalidImage);
      return;
    }
    setCropSrc(url);
  }

  async function upload(file: File) {
    setBusy("upload");
    setCropError(null);
    try {
      await onUpload(file);
      closeCrop();
    } catch (err) {
      setCropError(err instanceof Error && err.message ? err.message : labels.errors.uploadFailed);
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!onRemove || busy) return;
    setBusy("remove");
    setError(null);
    try {
      await onRemove();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : labels.errors.removeFailed);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        className="nx-photo-trigger"
        type="button"
        aria-haspopup="dialog"
        aria-label={showPhoto ? labels.changePhoto : labels.uploadPhoto}
        title={showPhoto ? labels.changePhoto : labels.uploadPhoto}
        onClick={() => {
          setError(null);
          setEditing(true);
        }}
      >
        <span className="nx-photo-frame">
          {showPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- user upload, any host
            <img src={photoUrl} alt="" onError={() => setBrokenUrl(photoUrl)} />
          ) : (
            <span aria-hidden>{initialsOf(name) || <Camera size={28} />}</span>
          )}
        </span>
        <span className="nx-photo-edit"><Camera size={16} aria-hidden /></span>
      </button>
      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title={labels.title}
        description={description}
        busy={busy !== null}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          trigger.current?.focus();
        }}
      >
        {error ? <Callout tone="red" role="alert">{error}</Callout> : null}
        <div className="nx-photo">
          <span className="nx-photo-frame">
            {showPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element -- user upload, any host
              <img src={photoUrl} alt={name || labels.photoAlt} onError={() => setBrokenUrl(photoUrl)} />
            ) : (
              <span aria-hidden>{initialsOf(name) || <Camera size={28} />}</span>
            )}
          </span>
          <div className="nx-photo-side">
            <div className="nx-photo-actions">
              <Btn
                variant={showPhoto ? "secondary" : "primary"}
                disabled={busy !== null}
                onClick={() => inputRef.current?.click()}
              >
                {showPhoto ? labels.changePhoto : labels.uploadPhoto}
              </Btn>
              {onRemove && photoUrl ? (
                <Btn variant="danger" loading={busy === "remove"} disabled={busy !== null} onClick={() => void remove()}>
                  {labels.removePhoto}
                </Btn>
              ) : null}
            </div>
            <span className="nx-hint">
              {fill(labels.acceptedHint, {
                formats,
                maxSizeMB: MAX_SIZE_MB,
                minWidth: MIN_EDGE,
                minHeight: MIN_EDGE,
              })}
            </span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED.join(",")}
            className="nx-sr"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => void pick(event)}
          />
        </div>
      </Dialog>
      {cropSrc ? (
        <CropDialog
          src={cropSrc}
          labels={labels.crop}
          busy={busy === "upload"}
          error={cropError}
          onCancel={closeCrop}
          onSave={(file) => void upload(file)}
        />
      ) : null}
    </>
  );
}
