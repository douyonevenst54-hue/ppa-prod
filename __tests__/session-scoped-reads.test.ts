import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * GET /api/wallet and GET /api/creator/stats used to take ?userId= and serve
 * that user's data to anyone. They must answer for the session user only.
 */

const { getSessionUser, findUnique, findTransactions, findContent } = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findUnique: vi.fn(),
  findTransactions: vi.fn(),
  findContent: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getSessionUser }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique },
    pPATransaction: { findMany: findTransactions },
    content: { findMany: findContent },
  },
}));

import { GET as getWallet } from "@/app/api/wallet/route";
import { GET as getCreatorStats } from "@/app/api/creator/stats/route";

const SESSION = { id: "user_me", piUserId: "pi_me", username: "me" };

const BALANCES: Record<string, number> = { user_me: 120, someone_else: 9999 };
const TRANSACTIONS = [
  { id: "t1", userId: "user_me", amount: 50, createdAt: new Date() },
  { id: "t2", userId: "user_me", amount: -20, createdAt: new Date() },
  { id: "t3", userId: "someone_else", amount: 9999, createdAt: new Date() },
];
const CONTENT = [
  { creatorId: "user_me", type: "poll", participantCount: 3 },
  { creatorId: "someone_else", type: "prediction", participantCount: 500 },
];

function get(path: string) {
  return new NextRequest(`http://localhost${path}`);
}

beforeEach(() => {
  getSessionUser.mockReset();
  // Answer by the id asked for, so reading the wrong user shows in the response.
  findUnique.mockReset().mockImplementation(async ({ where }) => ({ ppaBalance: BALANCES[where.id] }));
  findTransactions
    .mockReset()
    .mockImplementation(async ({ where }) => TRANSACTIONS.filter((t) => t.userId === where.userId));
  findContent
    .mockReset()
    .mockImplementation(async ({ where }) => CONTENT.filter((c) => c.creatorId === where.creatorId));
});

describe.each([
  { path: "/api/wallet", handler: getWallet },
  { path: "/api/creator/stats", handler: getCreatorStats },
])("GET $path without a session", ({ path, handler }) => {
  it.each(["", "?userId=someone_else"])("returns 401 and reads nothing (query: '%s')", async (query) => {
    getSessionUser.mockResolvedValue(null);
    const res = await handler(get(path + query));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Not signed in" });
    expect(findUnique).not.toHaveBeenCalled();
    expect(findTransactions).not.toHaveBeenCalled();
    expect(findContent).not.toHaveBeenCalled();
  });
});

describe.each(["", "?userId=someone_else"])("signed in (query: '%s')", (query) => {
  beforeEach(() => getSessionUser.mockResolvedValue(SESSION));

  it("GET /api/wallet returns the session user's wallet", async () => {
    const res = await getWallet(get(`/api/wallet${query}`));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toMatchObject({ balance: 120, todayEarned: 50, todaySpent: 20 });
    expect(data.transactions.map((t: { id: string }) => t.id)).toEqual(["t1", "t2"]);
  });

  it("GET /api/creator/stats returns the session user's stats", async () => {
    const res = await getCreatorStats(get(`/api/creator/stats${query}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      stats: { totalCreated: 1, totalEarned: 6, predictions: 0, polls: 1, challenges: 0 },
    });
  });
});
