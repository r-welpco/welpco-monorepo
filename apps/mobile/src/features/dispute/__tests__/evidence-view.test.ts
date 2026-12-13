import { evidenceView, hasEvidenceFiles } from "../evidence-view";

describe("evidenceView", () => {
  it("splits photos from other files and counts the ones without a link", () => {
    const view = evidenceView([
      { type: "file", key: "disputes/u/a.JPG", signedUrl: "https://files/a" },
      { type: "file", key: "disputes/u/b.pdf", signedUrl: "https://files/b" },
      { type: "file", key: "disputes/u/c.png", signedUrl: null },
      { type: "message", id: "m1" },
      { type: "file", key: "disputes/u/d.heic", signedUrl: "https://files/d" },
    ]);
    expect(view.photos).toEqual(["https://files/a", "https://files/d"]);
    expect(view.files).toEqual([{ index: 2, url: "https://files/b" }]);
    expect(view.unavailable).toBe(1);
  });

  it("handles a report without files", () => {
    expect(evidenceView(null)).toEqual({ photos: [], files: [], unavailable: 0 });
    expect(hasEvidenceFiles([{ type: "message", id: "m1" }])).toBe(false);
    expect(hasEvidenceFiles([{ type: "file", key: "disputes/u/a.png" }])).toBe(true);
  });
});
