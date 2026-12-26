import { apiFetch } from "@/lib/pi-session";

/**
 * The signed-in player's own record, or null when the server did not treat us as
 * that player.
 *
 * GET /api/user/[id] answers strangers too, with a public subset that has no
 * balance. Showing that as "your" account would display an empty balance, so
 * a record without one is not accepted here.
 */
export async function fetchOwnUser<T extends { id: string; ppaBalance: number }>(
  id: string,
): Promise<T | null> {
  const res = await apiFetch(`/api/user/${id}`);
  if (!res.ok) return null;
  const { user } = (await res.json()) as { user?: Partial<T> };
  return user?.id === id && typeof user.ppaBalance === "number" ? (user as T) : null;
}
