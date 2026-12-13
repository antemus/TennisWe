# TennisWe — 프로덕션 배포 및 운영 가이드

## 1. 사전 준비 체크리스트
- GitHub 레포지토리 푸시 완료 (`main` 브랜치)
- Supabase 프로젝트 생성 완료 (무료 플랜 기준 Organization 분리 권장)
- Vercel 계정 연결 (GitHub SSO)
- *(선택)* Kakao Developers 앱 생성 (카카오 로그인 사용 시)

---

## 2. Supabase 실환경 구축

1. Supabase Dashboard → **SQL Editor**로 이동합니다.
2. 아래 2개 파일을 순서대로 실행합니다:
   - `supabase/migrations/202612130001_initial_schema.sql` (12개 테이블, FK 인덱스, RLS, `join_session` / `cancel_session` RPC)
   - `supabase/seed.sql` *(선택: `강남 랠리방` 초기 시드 데이터)*
3. **Project Settings → API**에서 아래 두 값을 확인합니다:
   - `Project URL` (`NEXT_PUBLIC_SUPABASE_URL`)
   - `Publishable key` (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — *주의: `service_role` 시크릿 키는 절대 `NEXT_PUBLIC_*` 환경변수에 넣지 마세요.*

---

## 3. 카카오 로그인(Kakao OAuth) 설정

1. [Kakao Developers](https://developers.kakao.com/) → 내 애플리케이션 생성 → **카카오 로그인 활성화**.
2. **동의항목**: 닉네임(필수), 프로필 사진(선택).
3. **Redirect URI 등록**:
   ```text
   https://<YOUR-SUPABASE-PROJECT-REF>.supabase.co/auth/v1/callback
   ```
4. **Supabase Dashboard → Authentication → Providers → Kakao**에서 Client ID(REST API 키)와 Client Secret을 입력하고 저장합니다.
5. **Authentication → URL Configuration**:
   - **Site URL**: `https://your-domain.com` (또는 Vercel 배포 URL)
   - **Redirect URLs**: `https://your-domain.com/auth/callback`, `http://localhost:3000/auth/callback`

---

## 4. Vercel 배포

1. [Vercel](https://vercel.com/) → **Add New Project** → GitHub 레포지토리 선택.
2. **Environment Variables** 설정:
   ```env
   NEXT_PUBLIC_SITE_URL=https://your-domain.com
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
3. **Deploy** 클릭 후 생성된 URL에서 아래 항목을 점검합니다:
   - `/opengraph-image` 및 `/c/gangnam-rally/opengraph-image` 정상 렌더링 (카카오톡 링크 공유 시 미리보기 카드 확인)
   - `/manifest.webmanifest` 정상 응답 (모바일 홈 화면 추가 / PWA 설치 테스트)
   - `/auth/callback` 카카오 로그인 리다이렉트 정상 동작

---

## 5. 서비스명 · 도메인 최종 확정 시 변경 방법

1. `src/config/site.ts`에서 `name`, `koreanName`, `shortName`, `tagline`, `description`, `siteUrl`을 최종 브랜드에 맞게 수정합니다.
2. Vercel → Project Settings → **Domains**에 최종 도메인(`.kr`, `.com`, `.app`)을 연결하고 `NEXT_PUBLIC_SITE_URL`을 동일하게 업데이트한 뒤 재배포합니다.
