export const siteConfig = {
  /**
   * 서비스명 변경 시 아래 값만 수정하면
   * 헤더, PWA 매니페스트, OG 메타태그, 카톡 공지 문구에 일괄 반영됩니다.
   */
  name: "TennisWe",
  koreanName: "테니스위",
  shortName: "TennisWe",
  tagline: "오픈채팅방·클럽을 위한 올인원 테니스 매니저",
  description:
    "전국 테니스 게스트 모집·참여부터 번개 공지 복사, 대기열 관리, 자동 대진표(KDK·한울·밸런스), 랭킹/ELO, 1/N 정산까지 한 링크로 끝내세요.",
  keywords: [
    "테니스위",
    "TennisWe",
    "테니스We",
    "테니스 모임",
    "테니스 클럽 관리",
    "테니스 오픈채팅방",
    "테니스 대진표",
    "테니스 KDK 대진표",
    "테니스 한울 대진표",
    "테니스 랭킹",
    "테니스 ELO",
    "테니스 정산",
    "테니스 게스트 모집",
    "테니스 게스트 참여",
    "테니스 게스트 찾기",
    "테니스 번개",
  ],
  defaultClubSlug: "gangnam-rally",
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "https://tenniswe.irunda.co.kr",
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "support@irunda.co.kr",
  operatorName:
    process.env.NEXT_PUBLIC_OPERATOR_NAME || "이룬다부동산중개 (TennisWe)",
  themeColor: "#0F766E",
  backgroundColor: "#F8FAFC",
} as const;
