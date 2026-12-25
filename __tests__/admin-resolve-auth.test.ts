import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

/**
 * POST /api/admin/resolve kept its own admin list, which became empty (locking
 * every admin out) when PPA_ADMIN_USERNAMES was set to an empty value. It now
 * uses isAdminUsername(), like the other admin routes.
 */

const { getSessionUser, findUnique, updateMany } = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getSessionUser }));
vi.mock("@/lib/prisma", () => ({ prisma: { content: { findUnique, updateMany } } }));
vi.mock("@/lib/ppa/award", () => ({ award: vi.fn() }));

import { POST } from "@/app/api/admin/resolve/route";

const post = () =>
  POST(
    new NextRequest("http://localhost/api/admin/resolve", {
      method: "POST",
      body: JSON.stringify({ contentId: "missing", correctAnswer: "Yes" }),
    }),
  );

beforeEach(() => {
  getSessionUser.mockReset().mockResolvedValue(null);
  // Unknown market: an admin gets as far as a 404 and nothing is settled.
  findUnique.mockReset().mockResolvedValue(null);
  updateMany.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/admin/resolve admin check", () => {
  it.each(["", "   "])("lets the default admin in when the variable is %j", async (value) => {
    vi.stubEnv("PPA_ADMIN_USERNAMES", value);
    getSessionUser.mockResolvedValue({ id: "u1", username: "douyonevenst54" });
    expect((await post()).status).toBe(404);
  });

  it("follows the list when it is set, without a restart", async () => {
    vi.stubEnv("PPA_ADMIN_USERNAMES", "alice, bob");
    getSessionUser.mockResolvedValue({ id: "u2", username: "bob" });
    expect((await post()).status).toBe(404);
    getSessionUser.mockResolvedValue({ id: "u1", username: "douyonevenst54" });
    expect((await post()).status).toBe(401);
  });

  it("refuses visitors and ordinary players before touching the database", async () => {
    vi.stubEnv("PPA_ADMIN_USERNAMES", "");
    expect((await post()).status).toBe(401);
    getSessionUser.mockResolvedValue({ id: "u3", username: "someone" });
    expect((await post()).status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
