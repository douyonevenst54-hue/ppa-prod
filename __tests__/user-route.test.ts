import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * GET /api/user/[id] used to return piUserId and ppaBalance to anyone. Only the
 * user themselves may see those; everyone else gets the public stats.
 */

const { getSessionUser, findUnique } = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findUnique: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getSessionUser }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique } } }));

import { GET } from "@/app/api/user/[id]/route";

const ROWS: Record<string, Record<string, unknown>> = Object.fromEntries(
  ["user_me", "someone_else"].map((id) => [
    id,
    {
      id, piUserId: `pi_${id}`, username: id, ppaBalance: 500, accuracyRate: 60, reputationScore: 10,
      streakDays: 2, tier: "NEWCOMER", totalPredictions: 5, correctPredictions: 3, birthYear: 1990,
    },
  ]),
);
const PUBLIC_KEYS = [
  "accuracyRate", "correctPredictions", "id", "reputationScore", "streakDays", "tier", "totalPredictions", "username",
];

const get = (id: string, headers: Record<string, string> = {}) =>
  GET(new NextRequest(`http://localhost/api/user/${id}`, { headers }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  getSessionUser.mockReset().mockResolvedValue(null);
  // Returns only the selected columns, as Prisma does.
  findUnique.mockReset().mockImplementation(async ({ where, select }) => {
    const row = ROWS[where.id];
    return row ? Object.fromEntries(Object.keys(select).map((k) => [k, row[k]])) : null;
  });
});

describe("GET /api/user/[id]", () => {
  it("gives a visitor the public fields only", async () => {
    const res = await get("someone_else");
    expect(res.status).toBe(200);
    expect(Object.keys((await res.json()).user).sort()).toEqual(PUBLIC_KEYS);
  });

  it("gives another signed-in player the public fields only", async () => {
    getSessionUser.mockResolvedValue({ id: "user_me" });
    const res = await get("someone_else", { authorization: "Bearer t" });
    expect(Object.keys((await res.json()).user).sort()).toEqual(PUBLIC_KEYS);
  });

  it("gives the player their own balance and Pi id", async () => {
    getSessionUser.mockResolvedValue({ id: "user_me" });
    const { user } = await (await get("user_me", { authorization: "Bearer t" })).json();
    expect(user).toMatchObject({ id: "user_me", piUserId: "pi_user_me", ppaBalance: 500 });
    expect(Object.keys(user).sort()).toEqual([...PUBLIC_KEYS, "piUserId", "ppaBalance"].sort());
  });

  it("answers 401 to a token that no longer works, so the client signs in again", async () => {
    const res = await get("user_me", { authorization: "Bearer expired" });
    expect(res.status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown id", async () => {
    expect((await get("nobody")).status).toBe(404);
  });
});

describe("fetchOwnUser", () => {
  const respond = (body: unknown, status = 200) =>
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
  afterEach(() => vi.unstubAllGlobals());

  it("accepts a full record, including a zero balance", async () => {
    const { fetchOwnUser } = await import("@/lib/own-user");
    respond({ user: { id: "user_me", ppaBalance: 0 } });
    expect(await fetchOwnUser("user_me")).toEqual({ id: "user_me", ppaBalance: 0 });
  });

  it.each([
    ["the public record", { user: { id: "user_me", username: "me" } }, 200],
    ["someone else's record", { user: { id: "someone_else", ppaBalance: 5 } }, 200],
    ["a missing user", { error: "User not found" }, 404],
  ])("returns null for %s", async (_name, body, status) => {
    const { fetchOwnUser } = await import("@/lib/own-user");
    respond(body, status);
    expect(await fetchOwnUser("user_me")).toBeNull();
  });
});
