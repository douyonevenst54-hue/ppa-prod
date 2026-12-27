import { describe, it, expect, afterEach, vi } from "vitest";

/**
 * Pi Browser tokens live in memory, so after a reload the first authenticated
 * call has none and apiFetch() re-authenticates through the SDK. The SDK has to be
 * initialised before authenticate(), and on that path nothing else has
 * called init() yet.
 */

function sdk() {
  let ready = false;
  return {
    init: vi.fn(() => {
      ready = true;
    }),
    authenticate: vi.fn(async () => {
      if (!ready) throw new Error("Pi Network SDK was not initialized.");
      return { accessToken: "fresh-token" };
    }),
  };
}

async function load(window: object) {
  vi.resetModules();
  vi.stubGlobal("window", {
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    ...window,
  });
  // Stands in for a route that needs a session.
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { headers: Headers }) =>
      new Response("{}", { status: init.headers.get("Authorization") === "Bearer fresh-token" ? 200 : 401 }),
    ),
  );
  return import("@/lib/pi-session");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch with no token in memory", () => {
  it("initialises the SDK, re-authenticates and sends the token", async () => {
    const Pi = sdk();
    const s = await load({ Pi });
    const res = await s.apiFetch("/api/wallet");
    expect(res.status).toBe(200);
    expect(Pi.init).toHaveBeenCalled();
  });

  it("throws NotSignedInError when there is no way to get a token", async () => {
    const s = await load({});
    await expect(s.apiFetch("/api/wallet")).rejects.toBeInstanceOf(s.NotSignedInError);
  });
});
