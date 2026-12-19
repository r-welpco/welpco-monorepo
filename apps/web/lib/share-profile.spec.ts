import assert from "node:assert/strict";
import { it } from "node:test";
import { NextRequest } from "next/server";
import { shareCardQrTarget, shareCardUrlText, SHARE_CARD_FORMATS } from "../app/welper/_shared/share-card";
import { GET } from "../app/api/share-card/[welperId]/route";
import { fetchPublicWelperProfileByHandle } from "../app/welper/_shared/profile-data";

const request = new NextRequest("https://example.test/api/share-card/test");
const params = Promise.resolve({ welperId: "test" });

it("rechecks visibility on every card and handle lookup", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(init.cache, "no-store");
    return new Response(null, { status: 404 });
  });
  assert.equal(await fetchPublicWelperProfileByHandle("test"), null);
  const response = await GET(request, { params });
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.has("content-disposition"), false);
});

it("does not download a generic card or return a missing handle on a temporary outage", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  await assert.rejects(fetchPublicWelperProfileByHandle("test"));
  const response = await GET(request, { params });
  assert.equal(response.status, 503);
  assert.equal(response.headers.has("content-disposition"), false);
});

it("prints short addresses only and preserves scan attribution with or without a handle", () => {
  for (const handle of [null, "jane"]) {
    const profile = { welperId: "1234", handle };
    const host = "example.test";
    assert.equal(shareCardUrlText(profile, host), handle ? "example.test/w/jane" : host);
    for (const format of SHARE_CARD_FORMATS) {
      const url = new URL(shareCardQrTarget(profile, format, "https://" + host));
      assert.equal(url.host, host);
      assert.equal(url.pathname, handle ? "/w/jane" : "/welper/1234");
      assert.equal(url.search, "?src=qr-" + format);
    }
  }
});
