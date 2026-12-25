import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";

export const runtime = "edge";

const PILLS = [
  "울주실내테니스장",
  "두왕·남산테니스장",
  "야음테니스장",
  "문수테니스장",
  "공식 예약 바로가기",
];

export function GET() {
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
          background:
            "linear-gradient(135deg, #064E3B 0%, #0F766E 55%, #047857 100%)",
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
            ULSAN TENNIS COURT
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ fontSize: "66px", fontWeight: 800, lineHeight: 1.15 }}>
            울산 테니스 빈자리
          </div>
          <div
            style={{
              fontSize: "58px",
              fontWeight: 800,
              lineHeight: 1.18,
              color: "#BEF264",
            }}
          >
            실시간 코트 현황 조회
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
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control":
          "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    }
  );
}
