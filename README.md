# TennisWe (가칭) — 테니스 오픈채팅방 · 클럽 운영 플랫폼

카카오톡 오픈채팅방과 테니스 동호회의 **모집 공지 · 선착순/대기열 · 게스트 승인 · 자동 대진표(KDK/한울/밸런스) · 랭킹/ELO · 1/N 정산**을 모바일 링크 하나로 해결하는 PWA 웹앱입니다.

## 빠른 시작 (Demo Mode)

Supabase 환경변수 없이도 내장 데모 데이터(`강남 랠리방`)로 전체 화면과 카톡 공지 복사 기능을 바로 체험할 수 있습니다.

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:3000`에 접속한 뒤 **"데모 클럽 체험하기"**를 눌러 확인하세요.

## Supabase 연동 (Live Mode)

1. `.env.example`을 복사해 `.env.local`을 생성하고 Supabase URL과 Publishable Key를 입력합니다.
2. Supabase SQL Editor에서 아래 파일을 순서대로 실행합니다:
   - `supabase/migrations/202612130001_initial_schema.sql`
   - `supabase/seed.sql` (선택)
3. 자세한 연동 및 스키마 가이드는 [`docs/03-database-schema.md`](docs/03-database-schema.md)를 참고하세요.

## 서비스명 변경 방법

`src/config/site.ts`의 `name`, `koreanName`, `shortName`, `tagline`, `description` 값을 수정하면 앱 UI, PWA 매니페스트, OpenGraph 메타태그, 카톡 공지 템플릿에 일괄 반영됩니다.

## 스크립트

- `npm run dev` — 개발 서버 실행
- `npm run build` — 프로덕션 빌드
- `npm run typecheck` — TypeScript 타입 검사
- `npm test` — Vitest 단위 테스트 실행
