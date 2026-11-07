import { isDraftDirty, submitBlocker, validateDisputeDraft, EMPTY_DISPUTE_DRAFT } from "../dispute-form";
import {
  evidencePayload,
  evidenceReducer,
  evidenceResize,
  hasPendingUploads,
  MAX_EVIDENCE,
  remainingSlots,
  type EvidenceItem,
} from "../evidence-queue";

const messages = {
  subjectMin: "At least {min} characters.",
  subjectMax: "At most {max} characters.",
  categoryRequired: "Pick a category.",
  descriptionMax: "At most {max} characters.",
};

describe("evidence queue", () => {
  const add = (state: EvidenceItem[], ids: string[]) =>
    evidenceReducer(state, { type: "add", items: ids.map((id) => ({ id, uri: `file:///${id}.heic` })) });

  it("walks a photo through processing, upload and success", () => {
    let state = add([], ["a"]);
    expect(state[0]).toMatchObject({ status: "processing", processed: false });
    expect(hasPendingUploads(state)).toBe(true);

    state = evidenceReducer(state, { type: "processed", id: "a", uri: "file:///a.jpg" });
    expect(state[0]).toMatchObject({ status: "uploading", processed: true, uri: "file:///a.jpg" });

    state = evidenceReducer(state, { type: "uploaded", id: "a", key: "disputes/a.jpg" });
    expect(state[0]).toMatchObject({ status: "uploaded", key: "disputes/a.jpg" });
    expect(hasPendingUploads(state)).toBe(false);
    expect(evidencePayload(state)).toEqual([{ type: "file", key: "disputes/a.jpg" }]);
  });

  it("retries from the right step after a failure", () => {
    let state = add([], ["a", "b"]);
    state = evidenceReducer(state, { type: "failed", id: "a", error: "boom" });
    state = evidenceReducer(state, { type: "processed", id: "b", uri: "file:///b.jpg" });
    state = evidenceReducer(state, { type: "failed", id: "b", error: "boom" });
    expect(submitBlocker(state)).toBe("failedUploads");

    state = evidenceReducer(state, { type: "retry", id: "a" });
    state = evidenceReducer(state, { type: "retry", id: "b" });
    expect(state.map((i) => i.status)).toEqual(["processing", "uploading"]);
    expect(state.every((i) => i.error === undefined)).toBe(true);
    expect(submitBlocker(state)).toBe("uploading");
  });

  it("caps photos at the limit and frees a slot on remove", () => {
    let state = add([], ["1", "2", "3", "4"]);
    expect(remainingSlots(state)).toBe(1);
    state = add(state, ["5", "6", "7"]);
    expect(state).toHaveLength(MAX_EVIDENCE);
    expect(remainingSlots(state)).toBe(0);
    state = evidenceReducer(state, { type: "remove", id: "2" });
    expect(remainingSlots(state)).toBe(1);
    expect(evidenceReducer(state, { type: "reset" })).toEqual([]);
  });

  it("only sends uploaded photos", () => {
    const state: EvidenceItem[] = [
      { id: "a", uri: "a", status: "uploaded", processed: true, key: "k1" },
      { id: "b", uri: "b", status: "error", processed: true },
      { id: "c", uri: "c", status: "uploading", processed: true },
    ];
    expect(evidencePayload(state)).toEqual([{ type: "file", key: "k1" }]);
  });

  it("resizes only photos with a long edge over 2048", () => {
    expect(evidenceResize(4032, 3024)).toEqual({ width: 2048 });
    expect(evidenceResize(3024, 4032)).toEqual({ height: 2048 });
    expect(evidenceResize(1200, 900)).toBeNull();
    expect(evidenceResize(undefined, 900)).toBeNull();
  });
});

describe("dispute form", () => {
  it("requires a category and a 5-character subject", () => {
    const result = validateDisputeDraft({ category: null, subject: "abc", description: "" }, [], messages);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.category).toBe("Pick a category.");
      expect(result.errors.subject).toBe("At least 5 characters.");
    }
  });

  it("caps the description", () => {
    const result = validateDisputeDraft(
      { category: "quality", subject: "Rushed job", description: "x".repeat(5001) },
      [],
      messages,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.description).toBe("At most 5000 characters.");
  });

  it("builds a trimmed payload with uploaded evidence", () => {
    const evidence: EvidenceItem[] = [{ id: "a", uri: "a", status: "uploaded", processed: true, key: "k1" }];
    const result = validateDisputeDraft(
      { category: "overcharge", subject: "  Charged too much  ", description: "  Billed 3h for 2h.  " },
      evidence,
      messages,
    );
    expect(result).toEqual({
      ok: true,
      params: {
        category: "overcharge",
        subject: "Charged too much",
        description: "Billed 3h for 2h.",
        evidence: [{ type: "file", key: "k1" }],
      },
    });
  });

  it("omits an empty description and evidence", () => {
    const result = validateDisputeDraft({ category: "other", subject: "Something odd", description: "   " }, [], messages);
    expect(result).toEqual({ ok: true, params: { category: "other", subject: "Something odd" } });
  });

  it("tracks unsaved work", () => {
    expect(isDraftDirty(EMPTY_DISPUTE_DRAFT, [])).toBe(false);
    expect(isDraftDirty({ ...EMPTY_DISPUTE_DRAFT, subject: "x" }, [])).toBe(true);
    expect(isDraftDirty(EMPTY_DISPUTE_DRAFT, [{ id: "a", uri: "a", status: "uploading", processed: true }])).toBe(true);
    expect(submitBlocker([])).toBeNull();
  });
});
