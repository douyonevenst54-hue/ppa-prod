import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

/** What anyone may see: the same kind of stats the public profile page shows. */
const PUBLIC_FIELDS = {
  id: true,
  username: true,
  accuracyRate: true,
  reputationScore: true,
  streakDays: true,
  tier: true,
  totalPredictions: true,
  correctPredictions: true,
} as const;

/** Only for the user themselves. */
const OWN_FIELDS = { ...PUBLIC_FIELDS, piUserId: true, ppaBalance: true } as const;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSessionUser(req);

    // A token that no longer works gets a 401, not the public record, so that
    // apiFetch() signs in again and retries. No token at all is just a visitor.
    if (!session && req.headers.has("authorization")) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: session?.id === id ? OWN_FIELDS : PUBLIC_FIELDS,
    });

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ user });
  } catch (error) {
    console.error("User fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch user" },
      { status: 500 }
    );
  }
}