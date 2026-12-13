import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";
import { getDemoClubSnapshot } from "@/lib/demo-data";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function ClubOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const snapshot = getDemoClubSnapshot(slug);

  let clubName = snapshot?.club.name ?? slug;
  const inviteCode = snapshot ? snapshot.club.inviteCode : null;
  let description = snapshot?.club.description ?? "";

  if (!snapshot) {
    try {
      const supabase = await createServerSupabaseClient();
      if (supabase) {
        const { data: clubRow } = await supabase
          .from("clubs")
          .select("name, description")
          .eq("slug", slug)
          .maybeSingle();

        const row = clubRow as { name?: string | null; description?: string | null } | null;
        if (row?.name?.trim()) {
          clubName = row.name.trim();
          description = row.description?.trim() ?? "";
        } else {
          const { data: gateData } = await supabase.rpc("get_club_gate_info", {
            p_slug_or_code: slug,
          });
          const gate = gateData as { name?: string | null } | null;
          if (gate?.name?.trim()) {
            clubName = gate.name.trim();
          }
        }
      }
    } catch {
      // Fallback to slug
    }
  }

  const memberCount = snapshot?.members.length ?? null;
  const openSessions = snapshot
    ? snapshot.sessions.filter((s) => s.status === "open").length
    : null;
  const nextSessionTitle =
    snapshot?.sessions.find((s) => s.status === "open")?.title ??
    (description || "모임 일정 · 대진표 · 랭킹 · 1/N 정산");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #064E3B 0%, #0F766E 60%, #115E59 100%)",
          color: "#FFFFFF",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 22px",
              borderRadius: "9999px",
              background: "rgba(255,255,255,0.14)",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: "14px",
                height: "14px",
                borderRadius: "9999px",
                background: "#BEF264",
              }}
            />
            <span>{siteConfig.name}</span>
          </div>

          {inviteCode && (
            <div
              style={{
                display: "flex",
                padding: "10px 20px",
                borderRadius: "14px",
                background: "rgba(190,242,100,0.18)",
                border: "1px solid rgba(190,242,100,0.45)",
                color: "#BEF264",
                fontSize: "22px",
                fontWeight: 700,
              }}
            >
              초대코드 {inviteCode}
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ fontSize: "74px", fontWeight: 800, lineHeight: 1.1 }}>
            {clubName}
          </div>
          <div style={{ fontSize: "32px", color: "#CCFBF1", fontWeight: 600 }}>
            {nextSessionTitle}
          </div>
        </div>

        <div style={{ display: "flex", gap: "18px" }}>
          {memberCount != null ? (
            <div
              style={{
                display: "flex",
                padding: "14px 24px",
                borderRadius: "16px",
                background: "rgba(255,255,255,0.12)",
                fontSize: "24px",
                fontWeight: 700,
              }}
            >
              활동 회원 {memberCount}명
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                padding: "14px 24px",
                borderRadius: "16px",
                background: "rgba(255,255,255,0.12)",
                fontSize: "24px",
                fontWeight: 700,
              }}
            >
              테니스 클럽 · 오픈채팅방
            </div>
          )}
          {openSessions != null && (
            <div
              style={{
                display: "flex",
                padding: "14px 24px",
                borderRadius: "16px",
                background: "rgba(255,255,255,0.12)",
                fontSize: "24px",
                fontWeight: 700,
                color: "#BEF264",
              }}
            >
              모집중 모임 {openSessions}건
            </div>
          )}
        </div>
      </div>
    ),
    { ...size }
  );
}
