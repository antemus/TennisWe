# TennisWe — 데이터베이스 스키마 & Supabase 연동 가이드

## 1. 엔티티 관계도 (ERD)

```text
auth.users (Supabase Auth / Kakao OAuth)
  └── public.profiles (id PK/FK, nickname, avatar_url, gender, ntrp, career_months, hand)

public.clubs (id, slug, name, invite_code, is_public, bank_name, bank_account, bank_holder, scoring_rules)
  ├── public.club_members (id, club_id FK, user_id FK, nickname, role, gender, ntrp, elo_rating, status)
  ├── public.sessions (id, club_id FK, type, title, starts_at, ends_at, location, court_count,
  │                    capacity, male_limit, female_limit, min_ntrp, max_ntrp, member_fee, guest_fee, status)
  │     ├── public.guest_requests (id, club_id FK, session_id FK, name, gender, ntrp, career_months, status)
  │     ├── public.session_participants (id, session_id FK, member_id FK, guest_request_id FK,
  │     │                                display_name, status, waitlist_order)
  │     ├── public.matches (id, session_id FK, round_no, court_no, format, team_a_score, team_b_score, status)
  │     │     └── public.match_players (id, match_id FK, participant_id FK, team, slot)
  │     └── public.settlements (id, session_id FK, club_id FK, total_amount, breakdown_json, rounding_unit, bank_info)
  │           └── public.settlement_items (id, settlement_id FK, participant_id FK, display_name, weight, amount, is_paid)
  ├── public.rating_history (id, club_id FK, member_id FK, match_id FK, elo_before, elo_after, delta)
  └── public.membership_dues (id, club_id FK, period_key, member_id FK, amount, is_paid)
```

---

## 2. 설계 원칙 및 보안(RLS) 기준

1. **기본 키 전략**: `profiles.id`는 `auth.users(id)`를 참조하는 `uuid`, 나머지 테이블은 순차 삽입 성능과 인덱스 지역성이 우수한 `bigint generated always as identity`를 사용합니다.
2. **외래 키 인덱스 필수**: 모든 FK 컬럼에 B-Tree 인덱스를 생성해 `JOIN`과 `ON DELETE CASCADE` 성능을 확보합니다.
3. **RLS 성능 최적화 & 보안**:
   - 모든 `public` 테이블에 `ENABLE ROW LEVEL SECURITY` 적용.
   - `auth.role()` 대신 `TO anon` / `TO authenticated` 역할 지정.
   - `auth.uid()`는 `(select auth.uid())` 서브쿼리로 감싸 행 단위 재호출을 방지.
   - `UPDATE` 정책은 `USING`과 `WITH CHECK`를 모두 명시.
   - 복잡한 클럽 권한 검증 함수(`private.is_club_public`, `private.is_club_member`, `private.is_club_admin`)는 비노출 `private` 스키마에 정의합니다.
4. **공개 클럽 비로그인 조회 허용**: `clubs.is_public = true`인 경우 `anon` 사용자도 모임·참석자·대진표·랭킹을 조회할 수 있어 오픈채팅방 링크 공유 시 즉시 열람이 가능합니다.
5. **원자적 RPC 트랜잭션**:
   - `public.join_session(p_session_id)`: 세션 행에 `FOR UPDATE` 잠금을 걸어 동시 신청 시에도 정원 초과를 막고 자동으로 대기자(`waitlisted`)로 배정합니다.
   - `public.cancel_session(p_session_id)`: 확정자 취소 시 가장 낮은 `waitlist_order`를 가진 대기자를 즉시 `confirmed`로 승격합니다.

---

## 3. Supabase 실환경 연결 방법

1. Supabase 대시보드에서 새 Organization(예: `TennisWe`) 및 프로젝트를 생성합니다.
2. **SQL Editor**에서 아래 두 파일을 순서대로 실행합니다:
   - `supabase/migrations/202612130001_initial_schema.sql`
   - `supabase/seed.sql` *(선택: 데모 클럽 `강남 랠리방` 시드)*
3. `.env.example`을 복사해 `.env.local`을 생성하고 프로젝트의 **Project URL**과 **Publishable Key**(또는 Legacy Anon Key)를 입력합니다:
   ```env
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
4. *(Phase 2 카카오 로그인 연동 시)* Kakao Developers에서 REST API 키를 발급받고, Supabase Dashboard → Authentication → Providers → Kakao에 Client ID/Secret 및 Redirect URI(`https://<project-ref>.supabase.co/auth/v1/callback`)를 등록합니다.
