import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

export const alt = `${siteConfig.name} — ${siteConfig.tagline}`;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

const PILLS = [
  "번개 · 대기열 자동 승격",
  "KDK · 한울 자동 대진표",
  "ELO · 파트너 궁합 랭킹",
  "게스트 신청 · 승인",
  "1/N 정산 · 입금 매칭",
];

export default function OpenGraphImage() {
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
          background: "linear-gradient(135deg, #064E3B 0%, #0F766E 55%, #047857 100%)",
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
              gap: "14px",
              padding: "10px 22px",
              borderRadius: "9999px",
              background: "rgba(255,255,255,0.14)",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            <div
              style={{
                width: "16px",
                height: "16px",
                borderRadius: "9999px",
                background: "#BEF264",
              }}
            />
            <span>{siteConfig.name}</span>
          </div>

          <span style={{ fontSize: "22px", color: "#CCFBF1", fontWeight: 600 }}>
            KAKAO OPEN CHAT &amp; TENNIS CLUB
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ fontSize: "62px", fontWeight: 800, lineHeight: 1.18 }}>
            테니스 오픈채팅방 운영,
          </div>
          <div
            style={{
              fontSize: "62px",
              fontWeight: 800,
              lineHeight: 1.18,
              color: "#BEF264",
            }}
          >
            공지 · 대진표 · 정산을 한 링크로
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
          {PILLS.map((pill) => (
            <div
              key={pill}
              style={{
                display: "flex",
                padding: "10px 18px",
                borderRadius: "14px",
                background: "rgba(255,255,255,0.14)",
                border: "1px solid rgba(255,255,255,0.22)",
                fontSize: "20px",
                fontWeight: 600,
                color: "#F0FDFA",
              }}
            >
              {pill}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
