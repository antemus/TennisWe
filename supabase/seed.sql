-- TennisWe Demo Seed Data (강남 랠리방 / gangnam-rally)
-- Run after 202612130001_initial_schema.sql in Supabase SQL Editor.

with inserted_club as (
  insert into public.clubs (
    slug, name, description, invite_code, is_public,
    bank_name, bank_account, bank_holder
  )
  values (
    'gangnam-rally',
    '강남 랠리방',
    '강남·서초 평일 야간 번개 & 주말 정기 복식 오픈채팅방 클럽입니다.',
    'GN-RALLY',
    true,
    '카카오뱅크',
    '3333-01-9284712',
    '김민수(총무)'
  )
  on conflict (slug) do update set name = excluded.name
  returning id
),
members_data as (
  insert into public.club_members (club_id, nickname, role, gender, ntrp, career_months, hand, elo_rating)
  select ic.id, m.nickname, m.role, m.gender, m.ntrp, m.career_months, m.hand, m.elo_rating
  from inserted_club ic
  cross join (
    values
      ('박준영', 'owner',  'M', 4.0::numeric(2,1), 62, 'R', 1340),
      ('김민수', 'admin',  'M', 3.5::numeric(2,1), 44, 'R', 1295),
      ('이서연', 'admin',  'F', 3.0::numeric(2,1), 36, 'R', 1265),
      ('최우진', 'member', 'M', 3.5::numeric(2,1), 40, 'L', 1280),
      ('정하은', 'member', 'F', 2.5::numeric(2,1), 22, 'R', 1210),
      ('강도현', 'member', 'M', 3.0::numeric(2,1), 28, 'R', 1245),
      ('윤지혜', 'member', 'F', 3.0::numeric(2,1), 30, 'R', 1230),
      ('한승호', 'member', 'M', 2.5::numeric(2,1), 18, 'R', 1175),
      ('오수빈', 'member', 'F', 2.0::numeric(2,1), 10, 'R', 1140),
      ('송태양', 'member', 'M', 3.5::numeric(2,1), 48, 'R', 1310)
  ) as m(nickname, role, gender, ntrp, career_months, hand, elo_rating)
  returning id, club_id, nickname, gender, ntrp
),
inserted_sessions as (
  insert into public.sessions (
    club_id, type, title, starts_at, ends_at, location, court_info,
    court_count, capacity, min_ntrp, max_ntrp, member_fee, guest_fee, notice, status
  )
  select
    ic.id,
    s.type,
    s.title,
    s.starts_at,
    s.ends_at,
    s.location,
    s.court_info,
    s.court_count,
    s.capacity,
    s.min_ntrp,
    s.max_ntrp,
    s.member_fee,
    s.guest_fee,
    s.notice,
    s.status
  from inserted_club ic
  cross join (
    values
      (
        'flash',
        '금요 야간 번개 · 잠원한강',
        '2026-12-18 19:30:00+09'::timestamptz,
        '2026-12-18 22:00:00+09'::timestamptz,
        '잠원한강공원 테니스장',
        '1·2번 코트 (하드)',
        2, 8, 2.5::numeric(2,1), 4.0::numeric(2,1), 12000, 16000,
        'KDK 4게임 노애드 로테이션 진행합니다. 시작 10분 전 도착 부탁드려요!',
        'open'
      ),
      (
        'regular',
        '일요 정기모임 · 올림픽공원',
        '2026-12-20 09:00:00+09'::timestamptz,
        '2026-12-20 12:00:00+09'::timestamptz,
        '올림픽공원 테니스장',
        '3·4·5번 코트 (하드)',
        3, 12, 2.0::numeric(2,1), 4.5::numeric(2,1), 15000, 20000,
        '혼복·남복·여복 한울 로테이션으로 진행합니다. 새 볼 3캔 준비 완료.',
        'open'
      ),
      (
        'flash',
        '수요 퇴근 랠리 · 양재시민의숲',
        '2026-12-09 20:00:00+09'::timestamptz,
        '2026-12-09 22:00:00+09'::timestamptz,
        '양재시민의숲 테니스장',
        '2·3번 코트',
        2, 8, 2.5::numeric(2,1), 4.0::numeric(2,1), 11000, 15000,
        '6게임 1세트 노애드 진행 후 정산 완료했습니다.',
        'completed'
      )
  ) as s(type, title, starts_at, ends_at, location, court_info, court_count, capacity, min_ntrp, max_ntrp, member_fee, guest_fee, notice, status)
  returning id, club_id, title
)
insert into public.guest_requests (club_id, session_id, name, gender, ntrp, career_months, phone_last4, note, status)
select
  s.club_id,
  s.id,
  g.name,
  g.gender,
  g.ntrp,
  g.career_months,
  g.phone_last4,
  g.note,
  'pending'
from inserted_sessions s
cross join (
  values
    ('조현우', 'M', 3.0::numeric(2,1), 30, '4821', '오픈채팅방 보고 신청합니다! 즐겁게 복식 치고 싶습니다.'),
    ('서지민', 'F', 2.5::numeric(2,1), 18, '7304', '금요일 야간 게스트 자리 나면 참여 희망합니다.')
) as g(name, gender, ntrp, career_months, phone_last4, note)
where s.title like '금요 야간 번개%';
