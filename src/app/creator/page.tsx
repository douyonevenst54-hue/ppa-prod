"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { apiFetch, NotSignedInError } from "@/lib/pi-session";
import SignedOut from "@/components/SignedOut";

interface CreatorStats {
  totalCreated: number;
  totalEarned: number;
  predictions: number;
  polls: number;
  challenges: number;
}

export default function CreatorPage() {
  const { user, status } = useAuth();
  const [stats, setStats] = useState<CreatorStats>({
    totalCreated: 0,
    totalEarned: 0,
    predictions: 0,
    polls: 0,
    challenges: 0,
  });
  const [loading, setLoading] = useState(true);
  // The profile can be restored from cache while the Pi token is missing or
  // expired. Then there is a user but no session, and the route answers 401.
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    apiFetch("/api/creator/stats")
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.stats) setStats(data.stats);
        setSessionExpired(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof NotSignedInError) setSessionExpired(true);
        else console.error("Failed to fetch creator stats:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Keyed on the user object, not its id: signing in again after an expired
    // session gives the same id, and this has to run again.
  }, [user]);

  // Without this the page rendered its zero-initialised stats to a signed-out
  // visitor — "0 PPA earned, 0 predictions" presented as their own record,
  // which is a number the app invented rather than one it knows.
  if (sessionExpired || (!user && status !== "loading")) {
    return (
      <SignedOut title="Creator hub">
        Write predictions, polls and challenges for other players, and earn PPA
        when they play them. Sign in with Pi to start publishing.
      </SignedOut>
    );
  }

  return (
    <div style={{ padding: "0 0 80px 0" }}>
      <div style={{
        padding: "20px 16px 12px",
        borderBottom: "1px solid var(--border)",
        display: "flex", alignItems: "center", gap: 12,
      }}>
        <Link href="/" style={{ color: "var(--text-secondary)", textDecoration: "none", fontSize: 20 }}>←</Link>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>🎨 Creator Hub</div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            Create content. Earn when others engage.
          </div>
        </div>
      </div>

      <div style={{ padding: 16 }}>

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 20 }}>
          {[
            { label: "Created", value: loading ? "..." : stats.totalCreated },
            { label: "PPA Earned", value: loading ? "..." : stats.totalEarned },
            { label: "Predictions", value: loading ? "..." : stats.predictions },
          ].map((stat) => (
            <div key={stat.label} className="card" style={{ textAlign: "center", padding: "12px 8px" }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--accent-gold)", marginBottom: 2 }}>
                {stat.value}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Create Options */}
        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12, fontWeight: 600, letterSpacing: 1 }}>
          CREATE NEW
        </div>

        {[
          {
            href: "/creator/new/prediction",
            icon: "🧠",
            title: "Create Prediction",
            desc: "Post a yes/no prediction for the community",
            color: "#6c63ff",
            reward: "Earn 2 PPA per participant",
          },
          {
            href: "/creator/new/poll",
            icon: "🗳️",
            title: "Create Poll",
            desc: "Ask the community anything",
            color: "#00c9a7",
            reward: "Earn 1 PPA per vote",
          },
          {
            href: "/creator/new/challenge",
            icon: "🎯",
            title: "Create Challenge",
            desc: "Build a quiz challenge with your own questions",
            color: "#ff6584",
            reward: "Earn 3 PPA per player",
          },
        ].map((item) => (
          <Link key={item.href} href={item.href}>
            <div className="card" style={{
              marginBottom: 12,
              border: `1px solid ${item.color}44`,
              cursor: "pointer",
            }}>
              <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <div style={{
                  width: 44, height: 44, borderRadius: 12,
                  background: item.color + "22",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 22, flexShrink: 0,
                }}>
                  {item.icon}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4, color: item.color }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 6, lineHeight: 1.4 }}>
                    {item.desc}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--accent-gold)", fontWeight: 600 }}>
                    💰 {item.reward}
                  </div>
                </div>
                <div style={{ fontSize: 18, color: "var(--text-secondary)" }}>›</div>
              </div>
            </div>
          </Link>
        ))}

        {/* Info */}
        <div className="card" style={{
          background: "#6c63ff11",
          border: "1px solid #6c63ff44",
          marginTop: 8,
        }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: "var(--accent-primary)" }}>
            ⭐ How Creator Earnings Work
          </div>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6 }}>
            Every time someone interacts with your content you earn PPA automatically.
            Higher engagement = more PPA.
          </div>
        </div>

      </div>
    </div>
  );
}