import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * The four routes that approve and complete Pi payments.
 *
 * Only the edges are replaced: the session, the Prisma client (in memory) and
 * fetch (a small stand-in for Pi's payments API). The real creditTopUp() and
 * the real ledger run, so "credited once" is checked on the balance itself.
 */

const { getSessionUser, prismaMock } = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  prismaMock: {} as Record<string, unknown>,
}));
vi.mock("@/lib/auth", () => ({ getSessionUser }));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { POST as approvePayment } from "@/app/api/payments/approve/route";
import { POST as completePayment } from "@/app/api/payments/complete/route";
import { POST as approveTopUp } from "@/app/api/ppa/topup/approve/route";
import { POST as completeTopUp } from "@/app/api/ppa/topup/complete/route";

const ALICE = { id: "u-alice", piUserId: "pi-alice", username: "alice" };
const BOB = { id: "u-bob", piUserId: "pi-bob", username: "bob" };

// --- in-memory database ----------------------------------------------------

type TopUpRow = {
  piPaymentId: string;
  userId: string;
  amountPi: string;
  ppaAmount: number;
  status: string;
  piTxid?: string;
};
type LedgerRow = {
  id: string;
  userId: string;
  amount: number;
  type: string;
  balanceAfter: number;
  rowHash: string;
  idempotencyKey?: string | null;
};

let users: { id: string; piUserId: string; ppaBalance: number }[];
let topUps: Map<string, TopUpRow>;
let ledger: LedgerRow[];

type ById = { where: { piPaymentId: string } };

Object.assign(prismaMock, {
  topUp: {
    findUnique: async ({ where }: ById) => topUps.get(where.piPaymentId) ?? null,
    upsert: async (args: ById & { create: TopUpRow; update: Partial<TopUpRow> }) => {
      const row = topUps.get(args.where.piPaymentId);
      if (row) Object.assign(row, args.update);
      else topUps.set(args.where.piPaymentId, { ...args.create });
    },
    update: async ({ where, data }: ById & { data: Partial<TopUpRow> }) => {
      const row = topUps.get(where.piPaymentId);
      if (!row) throw new Error("no such top-up");
      Object.assign(row, data);
    },
  },
  user: {
    findUnique: async ({ where }: { where: { piUserId: string } }) =>
      users.find((u) => u.piUserId === where.piUserId) ?? null,
    update: async ({ where, data }: { where: { id: string }; data: { ppaBalance: number } }) => {
      Object.assign(users.find((u) => u.id === where.id)!, data);
    },
  },
  pPATransaction: {
    findUnique: async ({ where }: { where: { idempotencyKey: string } }) =>
      ledger.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null,
    findFirst: async ({ where }: { where: { userId: string } }) =>
      ledger.filter((r) => r.userId === where.userId).at(-1) ?? null,
    create: async ({ data }: { data: Omit<LedgerRow, "id"> }) => {
      const row = { id: `tx-${ledger.length + 1}`, ...data };
      ledger.push(row);
      return row;
    },
  },
  // The only raw query is the ledger's SELECT ... FOR UPDATE by piUserId.
  $queryRaw: async (_sql: TemplateStringsArray, piUserId: string) =>
    users.filter((u) => u.piUserId === piUserId),
  $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(prismaMock),
});

const balanceOf = (user: { id: string }) => users.find((u) => u.id === user.id)!.ppaBalance;
const credits = () => ledger.filter((r) => r.type === "topup");

// --- stand-in for Pi's API -------------------------------------------------

type PiPayment = {
  amount: number | string;
  user_uid: string;
  status: { transaction_verified: boolean; developer_completed: boolean };
};
let piPayments: Map<string, PiPayment>;
let piCalls: string[];
/** Makes Pi answer 500 to /approve and /complete. */
let piDown: boolean;

function addPiPayment(id: string, over: Partial<PiPayment> = {}) {
  piPayments.set(id, {
    amount: 1,
    user_uid: ALICE.piUserId,
    status: { transaction_verified: true, developer_completed: false },
    ...over,
  });
}

const piFetch = async (url: string, init?: RequestInit) => {
  expect(new Headers(init?.headers).get("Authorization")).toBe("Key test-key");
  const [, id, action] = url.match(/^https:\/\/api\.minepi\.com\/v2\/payments\/([^/]+)(?:\/(\w+))?$/)!;
  const payment = piPayments.get(id);
  if (!action) {
    return payment ? Response.json(payment) : new Response("not found", { status: 404 });
  }
  expect(init?.method).toBe("POST");
  piCalls.push(`${action} ${id}`);
  if (piDown || !payment) return new Response("error", { status: 500 });
  if (action === "complete") {
    // Pi refuses to complete the same payment twice.
    if (payment.status.developer_completed) return new Response("already completed", { status: 400 });
    payment.status.developer_completed = true;
  }
  return Response.json({});
};

const post = (handler: (req: NextRequest) => Promise<Response>, body: unknown) =>
  handler(
    new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body) }),
  );

beforeEach(() => {
  users = [
    { id: ALICE.id, piUserId: ALICE.piUserId, ppaBalance: 100 },
    { id: BOB.id, piUserId: BOB.piUserId, ppaBalance: 0 },
  ];
  topUps = new Map();
  ledger = [];
  piPayments = new Map();
  piCalls = [];
  piDown = false;
  getSessionUser.mockReset().mockResolvedValue(ALICE);
  vi.stubEnv("PI_API_KEY", "test-key");
  vi.stubGlobal("fetch", vi.fn(piFetch));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const nothingHappened = () => {
  expect(piCalls).toEqual([]);
  expect(topUps.size).toBe(0);
  expect(ledger).toEqual([]);
  expect(balanceOf(ALICE)).toBe(100);
};

describe.each([
  ["payments/approve", approvePayment],
  ["payments/complete", completePayment],
  ["ppa/topup/approve", approveTopUp],
  ["ppa/topup/complete", completeTopUp],
])("POST /api/%s", (_name, handler) => {
  it("answers 401 without a session and never contacts Pi", async () => {
    addPiPayment("p1");
    getSessionUser.mockResolvedValue(null);
    expect((await post(handler, { paymentId: "p1", txid: "t1" })).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
    nothingHappened();
  });

  it("answers 400 without a payment id", async () => {
    expect((await post(handler, { txid: "t1" })).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown payment", async () => {
    expect((await post(handler, { paymentId: "nope", txid: "t1" })).status).toBe(404);
    nothingHappened();
  });
});

describe.each([
  ["payments/approve", approvePayment],
  ["payments/complete", completePayment],
  ["ppa/topup/approve", approveTopUp],
])("POST /api/%s ownership", (_name, handler) => {
  it("answers 403 when Pi says the payment is someone else's", async () => {
    addPiPayment("p1", { user_uid: BOB.piUserId });
    expect((await post(handler, { paymentId: "p1", txid: "t1" })).status).toBe(403);
    nothingHappened();
  });
});

describe.each([
  ["payments/approve", approvePayment],
  ["payments/complete", completePayment],
])("POST /api/%s amount", (_name, handler) => {
  it.each([0, -1, "abc"])("refuses a payment of %j Pi", async (amount) => {
    addPiPayment("p1", { amount });
    expect((await post(handler, { paymentId: "p1", txid: "t1" })).status).toBe(400);
    nothingHappened();
  });

  it("records Pi's amount, not one sent by the client", async () => {
    addPiPayment("p1", { amount: 2 });
    const res = await post(handler, { paymentId: "p1", txid: "t1", amount: 500, ppaAmount: 500_000 });
    expect(res.status).toBe(200);
    expect(topUps.get("p1")).toMatchObject({ userId: ALICE.id, amountPi: "2", ppaAmount: 2000 });
  });
});

describe("POST /api/ppa/topup/approve", () => {
  it.each([0.1, 3, 1000, "abc"])("refuses %j Pi, which is not a top-up tier", async (amount) => {
    addPiPayment("p1", { amount });
    const res = await post(approveTopUp, { paymentId: "p1", amount: 1 });
    expect(res.status).toBe(400);
    nothingHappened();
  });

  it.each([
    [0.5, 500],
    [5, 5000],
  ])("approves a %d Pi tier as %d PPA, without crediting yet", async (amount, ppaAmount) => {
    addPiPayment("p1", { amount });
    expect((await post(approveTopUp, { paymentId: "p1" })).status).toBe(200);
    expect(piCalls).toEqual(["approve p1"]);
    expect(topUps.get("p1")).toMatchObject({ userId: ALICE.id, ppaAmount, status: "APPROVED" });
    expect(balanceOf(ALICE)).toBe(100);
  });

  it("keeps the first record when approve is repeated", async () => {
    addPiPayment("p1");
    await post(approveTopUp, { paymentId: "p1" });
    addPiPayment("p1", { amount: 5 });
    await post(approveTopUp, { paymentId: "p1" });
    expect(topUps.get("p1")).toMatchObject({ ppaAmount: 1000 });
  });

  it("answers 502 when Pi refuses the approval", async () => {
    addPiPayment("p1");
    piDown = true;
    expect((await post(approveTopUp, { paymentId: "p1" })).status).toBe(502);
  });
});

describe("POST /api/ppa/topup/complete", () => {
  beforeEach(async () => {
    addPiPayment("p1");
    await post(approveTopUp, { paymentId: "p1" });
    piCalls = [];
  });

  it("answers 400 without a txid", async () => {
    expect((await post(completeTopUp, { paymentId: "p1" })).status).toBe(400);
    expect(piCalls).toEqual([]);
  });

  it("answers 403 for a top-up recorded for another user", async () => {
    getSessionUser.mockResolvedValue(BOB);
    expect((await post(completeTopUp, { paymentId: "p1", txid: "t1" })).status).toBe(403);
    expect(piCalls).toEqual([]);
    expect(ledger).toEqual([]);
  });

  it("credits the recorded amount once", async () => {
    const res = await post(completeTopUp, { paymentId: "p1", txid: "t1", amount: 999_999 });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ credited: 1000, balance: 1100, replay: false });
    expect(topUps.get("p1")).toMatchObject({ status: "COMPLETED", piTxid: "t1" });
    expect(balanceOf(ALICE)).toBe(1100);
  });

  it("does not credit again when Pi refuses the replay", async () => {
    await post(completeTopUp, { paymentId: "p1", txid: "t1" });
    expect((await post(completeTopUp, { paymentId: "p1", txid: "t1" })).status).toBe(502);
    expect(credits()).toHaveLength(1);
    expect(balanceOf(ALICE)).toBe(1100);
  });

  it("does not credit again even if Pi accepts the replay", async () => {
    await post(completeTopUp, { paymentId: "p1", txid: "t1" });
    piPayments.get("p1")!.status.developer_completed = false;
    const res = await post(completeTopUp, { paymentId: "p1", txid: "t1" });
    expect(await res.json()).toMatchObject({ credited: 0, balance: 1100, replay: true });
    expect(credits()).toHaveLength(1);
    expect(balanceOf(ALICE)).toBe(1100);
  });

  it("credits nothing when Pi cannot complete the payment", async () => {
    piDown = true;
    expect((await post(completeTopUp, { paymentId: "p1", txid: "t1" })).status).toBe(502);
    expect(topUps.get("p1")).toMatchObject({ status: "FAILED" });
    expect(ledger).toEqual([]);
    expect(balanceOf(ALICE)).toBe(100);
  });
});

describe("POST /api/payments/complete", () => {
  const complete = () => post(completePayment, { paymentId: "p1", txid: "t1" });

  it("answers 400 without a txid", async () => {
    addPiPayment("p1");
    expect((await post(completePayment, { paymentId: "p1" })).status).toBe(400);
    nothingHappened();
  });

  it("credits a payment that was never recorded here", async () => {
    addPiPayment("p1");
    const res = await complete();
    expect(await res.json()).toMatchObject({ credited: 1000, balance: 1100, recovered: true });
    expect(topUps.get("p1")).toMatchObject({ status: "COMPLETED", piTxid: "t1" });
  });

  it("credits a payment Pi already completed, without completing it again", async () => {
    addPiPayment("p1", { status: { transaction_verified: true, developer_completed: true } });
    expect((await complete()).status).toBe(200);
    expect(piCalls).toEqual([]);
    expect(balanceOf(ALICE)).toBe(1100);
  });

  it("does not credit twice when replayed", async () => {
    addPiPayment("p1");
    await complete();
    const res = await complete();
    expect(await res.json()).toMatchObject({ credited: 0, balance: 1100, recovered: false });
    expect(credits()).toHaveLength(1);
    expect(balanceOf(ALICE)).toBe(1100);
  });

  it("does not credit a payment the top-up route already credited", async () => {
    addPiPayment("p1");
    await post(approveTopUp, { paymentId: "p1" });
    await post(completeTopUp, { paymentId: "p1", txid: "t1" });
    expect(await (await complete()).json()).toMatchObject({ credited: 0, balance: 1100 });
    expect(credits()).toHaveLength(1);
  });

  it("still credits when completion fails but the transaction is verified", async () => {
    addPiPayment("p1");
    piDown = true;
    expect((await complete()).status).toBe(200);
    expect(balanceOf(ALICE)).toBe(1100);
  });

  it("credits nothing when completion fails and the transaction is not verified", async () => {
    addPiPayment("p1", { status: { transaction_verified: false, developer_completed: false } });
    piDown = true;
    expect((await complete()).status).toBe(502);
    expect(topUps.get("p1")).toMatchObject({ status: "FAILED" });
    expect(ledger).toEqual([]);
  });
});

describe("POST /api/payments/approve", () => {
  it("approves with Pi and records the payment, without crediting", async () => {
    addPiPayment("p1");
    expect((await post(approvePayment, { paymentId: "p1" })).status).toBe(200);
    expect(piCalls).toEqual(["approve p1"]);
    expect(topUps.get("p1")).toMatchObject({ status: "APPROVED", ppaAmount: 1000 });
    expect(balanceOf(ALICE)).toBe(100);
  });

  it("answers 400 when Pi refuses the approval", async () => {
    addPiPayment("p1");
    piDown = true;
    expect((await post(approvePayment, { paymentId: "p1" })).status).toBe(400);
  });
});
