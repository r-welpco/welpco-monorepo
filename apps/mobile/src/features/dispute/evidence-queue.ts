/**
 * Evidence photos for "Report a problem": each photo is re-encoded, then
 * uploaded as soon as it's picked; the form submits the S3 keys. This is the
 * pure state machine (reducer + selectors); `use-evidence.ts` drives it.
 */

/** BFF limit per dispute (CreateDisputeDto evidence ≤ 5). */
export const MAX_EVIDENCE = 5;
/** Re-encoded long edge (D6). */
export const EVIDENCE_MAX_EDGE = 2048;
export const EVIDENCE_JPEG_QUALITY = 0.8;

export type EvidenceStatus = "processing" | "uploading" | "uploaded" | "error";

export interface EvidenceItem {
  id: string;
  /** Picked file before processing; the re-encoded JPEG afterwards. */
  uri: string;
  status: EvidenceStatus;
  /** Set once the re-encoded JPEG exists, so a retry skips re-encoding. */
  processed: boolean;
  key?: string;
  error?: string;
}

export type EvidenceAction =
  | { type: "add"; items: Array<{ id: string; uri: string }> }
  | { type: "processed"; id: string; uri: string }
  | { type: "uploaded"; id: string; key: string }
  | { type: "failed"; id: string; error: string }
  | { type: "retry"; id: string }
  | { type: "remove"; id: string }
  | { type: "reset" };

export function evidenceReducer(state: EvidenceItem[], action: EvidenceAction): EvidenceItem[] {
  switch (action.type) {
    case "add": {
      const room = remainingSlots(state);
      const added = action.items.slice(0, room).map<EvidenceItem>((item) => ({
        id: item.id,
        uri: item.uri,
        status: "processing",
        processed: false,
      }));
      return [...state, ...added];
    }
    case "processed":
      return state.map((item) =>
        item.id === action.id ? { ...item, uri: action.uri, processed: true, status: "uploading" } : item,
      );
    case "uploaded":
      return state.map((item) =>
        item.id === action.id ? { ...item, key: action.key, status: "uploaded", error: undefined } : item,
      );
    case "failed":
      return state.map((item) => (item.id === action.id ? { ...item, status: "error", error: action.error } : item));
    case "retry":
      return state.map((item) =>
        item.id === action.id
          ? { ...item, status: item.processed ? "uploading" : "processing", error: undefined }
          : item,
      );
    case "remove":
      return state.filter((item) => item.id !== action.id);
    case "reset":
      return [];
    default:
      return state;
  }
}

/** How many more photos fit. */
export function remainingSlots(items: readonly EvidenceItem[], max = MAX_EVIDENCE): number {
  return Math.max(0, max - items.length);
}

/** True while any photo is still being processed or uploaded. */
export function hasPendingUploads(items: readonly EvidenceItem[]): boolean {
  return items.some((item) => item.status === "processing" || item.status === "uploading");
}

export function hasFailedUploads(items: readonly EvidenceItem[]): boolean {
  return items.some((item) => item.status === "error");
}

/** Evidence payload for `createDispute`, from the photos that finished uploading. */
export function evidencePayload(items: readonly EvidenceItem[]): Array<{ type: "file"; key: string }> {
  return items
    .filter((item): item is EvidenceItem & { key: string } => item.status === "uploaded" && !!item.key)
    .map((item) => ({ type: "file", key: item.key }));
}

/**
 * Target size for the re-encode: the long edge at most `maxEdge`, keeping the
 * aspect ratio. Null when the photo is already small enough (or its size is
 * unknown), so only the JPEG re-encode runs.
 */
export function evidenceResize(
  width: number | null | undefined,
  height: number | null | undefined,
  maxEdge = EVIDENCE_MAX_EDGE,
): { width: number } | { height: number } | null {
  if (!width || !height) return null;
  if (Math.max(width, height) <= maxEdge) return null;
  return width >= height ? { width: maxEdge } : { height: maxEdge };
}
