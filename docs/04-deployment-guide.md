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

---

## 6. 인앱 알림함 · Web Push · 사전취소 마감 1시간 전 리마인더 설정

### 6-1. Supabase 마이그레이션 실행
Supabase Dashboard → **SQL Editor**에서 아래 파일을 순서대로 실행합니다:
- `supabase/migrations/202612200001_notifications_and_web_push.sql`
  - `guest_requests.requested_by` 추가 (지인 대리 신청자 알림 추적)
  - `notifications`, `push_subscriptions`, `notification_preferences` 테이블 및 RLS 생성
  - 게스트 신청/승인/반려, 대기 승격, 마감 후 취소, 모임 생성/변경/취소 자동 트리거 등록
  - `public.enqueue_pre_cancel_reminders()` RPC 생성 (클럽 `pre_notice_am_hours` / `pre_notice_pm_hours` 마감 1시간 전 리마인더)
  - `notifications` 테이블을 `supabase_realtime` 퍼블리케이션에 추가
- `supabase/migrations/202612200002_guest_recruit_alerts.sql`
  - `notifications.type`에 `'guest_recruit_match'` 추가, `notification_preferences.notify_guest_recruit_alerts` 추가
  - `guest_alert_subscriptions` 테이블 생성 (1인당 최대 5개 규칙, 지도 반경·지역·키워드·요일·시간대·NTRP 필터)
  - `private.haversine_km()` 거리 계산 함수 및 `sessions` 트리거 등록 (신규 게스트 모집 오픈 또는 `guest_recruit: false → true` 전환 시 자동 매칭)

### 6-2. VAPID 키 발급 및 환경변수 등록
```bash
npx web-push generate-vapid-keys
```
Vercel → Project Settings → **Environment Variables**에 아래 값을 추가하고 재배포합니다:
```env
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<발급된 Public Key>
VAPID_PRIVATE_KEY=<발급된 Private Key>
VAPID_SUBJECT=mailto:admin@your-domain.com
SUPABASE_SERVICE_ROLE_KEY=<Supabase Secret / service_role Key>
NOTIFICATION_WEBHOOK_SECRET=<임의 긴 문자열 (선택: Database Webhook 연동 시)>
CRON_SECRET=<임의 긴 문자열 (리마인더 크론 보호용)>
```
*주의: `VAPID_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NOTIFICATION_WEBHOOK_SECRET`, `CRON_SECRET`에는 절대 `NEXT_PUBLIC_` 접두사를 붙이지 마세요.*

### 6-3. 사전취소 마감 1시간 전 리마인더 스케줄링 (Supabase `pg_cron` 권장)
Vercel Hobby 플랜은 일 1회 Cron만 지원하므로, 10분 간격 실행을 위해 Supabase SQL Editor에서 아래 SQL을 등록합니다:
```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'tenniswe-pre-cancel-reminders',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://your-domain.com/api/cron/session-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <YOUR_CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

### 6-4. (선택) Supabase Database Webhook 연동
클라이언트에서 실행되지 않은 DB 직접 수정/트리거 알림까지 빠짐없이 푸시로 보내려면 Supabase Dashboard → **Database → Webhooks**에서 아래 웹훅을 추가합니다:
- Table: `public.notifications` / Events: `INSERT`
- URL: `https://your-domain.com/api/notifications/dispatch`
- HTTP Headers: `x-notification-secret: <YOUR_NOTIFICATION_WEBHOOK_SECRET>`

---

## 7. Play Store (TWA) 심사 대비 마이그레이션 및 환경변수

### 7-1. Supabase 마이그레이션 실행
Supabase Dashboard → **SQL Editor**에서 아래 파일을 실행합니다:
- `supabase/migrations/202612270001_play_store_compliance.sql`
  - `public.comment_reports` 테이블 및 RLS 생성 (모임 댓글 신고/관리자 검토용)
  - `public.report_session_comment(p_comment_id, p_reason, p_detail)` 인증 RPC 등록
  - `public.prepare_user_account_deletion(p_user_id)` `service_role` 전용 RPC 등록 (단독 방장 클럽 삭제, 푸시/맞춤 알림 삭제, 경기·정산·댓글·공지 익명화)

### 7-2. Vercel 환경변수 확인
```env
NEXT_PUBLIC_CONTACT_EMAIL=support@irunda.co.kr
NEXT_PUBLIC_OPERATOR_NAME="이룬다부동산중개 (TennisWe)"
VAPID_SUBJECT=mailto:support@irunda.co.kr
SUPABASE_SERVICE_ROLE_KEY=<Supabase Secret / service_role Key>
TWA_PACKAGE_NAME=kr.co.irunda.tenniswe
TWA_SHA256_CERT_FINGERPRINTS=<Play 앱 서명 SHA-256>,<업로드 키 SHA-256>
```
- `SUPABASE_SERVICE_ROLE_KEY`가 설정되어 있어야 앱 내 **내 프로필 → 계정 삭제 안내** 및 `/api/account/delete` 즉시 삭제가 정상 동작합니다.
- Play Console 스토어 등록 아이콘 및 Android Adaptive Icon에는 모서리 여백이 없는 정사각형 `public/icons/icon-maskable-512.png`를 사용하세요.

---

## 8. 카카오페이 송금 · 실외 코트 날씨 · 코트 빈자리 알림 배포 설정

### 8-1. Supabase 마이그레이션 실행
Supabase Dashboard → **SQL Editor**에서 아래 파일을 순서대로 실행합니다:
1. `supabase/migrations/202612300001_kakaopay_transfer_links.sql`
   - `clubs`, `profiles`, `settlements` 테이블에 `kakaopay_link` 컬럼 및 `https://qr.kakaopay.com/...` 화이트리스트 CHECK 제약 추가
   - `get_my_activity()` RPC가 정산·회비 항목에 `kakaopay_link`를 포함하도록 갱신
2. `supabase/migrations/202612300002_court_availability_alerts.sql`
   - `notifications.type`에 `'court_slot_opened'` 추가 및 `notification_preferences.notify_court_alerts` 컬럼 추가
   - `public.court_alert_subscriptions` (권한자 전용 RLS, 사용자당 최대 5개), `public.court_availability_snapshots` (`service_role` 전용), `public.enqueue_court_alert_notifications()` RPC 등록

### 8-2. 기상청 단기예보 API 키 등록 (실외 코트 날씨 표시)
1. [공공데이터포털](https://www.data.go.kr/)에서 **기상청_단기예보 ((구)_동네예보) 조회서비스** 활용신청 후 인증키(Encoding 또는 Decoding 키)를 발급받습니다.
2. Vercel → Project Settings → **Environment Variables**에 아래 값을 추가하고 재배포합니다 (`NEXT_PUBLIC_` 접두사 금지):
```env
KMA_SERVICE_KEY=<발급받은 기상청 단기예보 인증키>
```

### 8-3. 코트 빈자리(취소표) 5분 간격 감시 스케줄링 (Supabase `pg_cron`)
Supabase SQL Editor에서 아래 SQL을 실행해 5분마다 `/api/cron/court-alerts`를 호출하도록 등록합니다 (새벽 00:15~05:44 KST는 자동 스킵됩니다):
```sql
select cron.schedule(
  'tenniswe-court-vacancy-alerts',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://your-domain.com/api/cron/court-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <YOUR_CRON_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
```
- Play Console **앱 액세스 권한**에는 해외 심사관이 카카오 로그인 없이 테스트할 수 있도록 홈 화면의 **데모 클럽 체험하기** 안내를 기재해 두세요.
- Play Console **데이터 삭제 URL**에는 `https://tenniswe.irunda.co.kr/account-deletion`, **개인정보처리방침 URL**에는 `https://tenniswe.irunda.co.kr/privacy`를 등록하세요.
