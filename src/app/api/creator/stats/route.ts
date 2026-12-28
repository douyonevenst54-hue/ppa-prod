import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: NextRequest) {
  // The user comes from the session only. A userId in the query is ignored:
  // it used to be trusted, which let anyone read anyone's stats.
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const userId = session.id;

  try {
    const content = await prisma.content.findMany({
      where: { creatorId: userId },
      select: {
        type: true,
        participantCount: true,
      },
    });

    const totalCreated = content.length;
    const predictions = content.filter(c => c.type === "prediction").length;
    const polls = content.filter(c => c.type === "poll").length;
    const challenges = content.filter(c => c.type === "challenge").length;

    // Calculate earnings from engagement
    const totalEngagement = content.reduce((sum, c) => sum + c.participantCount, 0);
    const totalEarned = Math.floor(totalEngagement * 2); // 2 PPA per engagement

    return NextResponse.json({
      stats: {
        totalCreated,
        totalEarned,
        predictions,
        polls,
        challenges,
      },
    });
  } catch (error) {
    console.error("Creator stats error:", error);
    return NextResponse.json(
      { error: "Failed to fetch stats" },
      { status: 500 }
    );
  }
}