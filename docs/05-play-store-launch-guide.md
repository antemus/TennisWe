# TennisWe — Google Play Store (TWA) 출시 가이드

현재 로컬 환경에 JDK / Android SDK / Bubblewrap CLI가 설치되어 있지 않으므로, **설치 없이 웹으로 바로 `.aab`를 만드는 PWABuilder 방식(권장)**과 **로컬 Bubblewrap CLI 방식** 두 가지를 모두 안내합니다.

---

## 1. 전체 출시 흐름 (왜 배포가 2번 필요한가요?)

TWA 앱은 `https://tenniswe.irunda.co.kr`을 그대로 감싸는 구조이므로 **배포를 딱 2번** 하면 끝납니다.

```text
[1차 배포 · 패키징 전 필수]
  └ Supabase SQL (202612270001_play_store_compliance.sql) 실행
  └ Vercel 환경변수 확인 (NEXT_PUBLIC_OPERATOR_NAME, VAPID_SUBJECT, SUPABASE_SERVICE_ROLE_KEY)
  └ Git push → Vercel 배포 (인앱 탈퇴, 댓글 신고, 최신 정책 페이지 실서비스 반영)

[Android .aab 생성]
  └ PWABuilder (웹, 권장) 또는 Bubblewrap CLI (twa/twa-manifest.json 사용)

[Play Console 등록 & SHA-256 확보]
  └ 앱 생성 → .aab 업로드 (내부 테스트 또는 비공개 테스트)
  └ 설정 → 앱 서명 → "앱 서명 키 인증서" SHA-256 지문 복사 (+ 업로드 키 SHA-256)

[2차 배포 · 주소창 제거]
  └ Vercel에 TWA_PACKAGE_NAME, TWA_SHA256_CERT_FINGERPRINTS 등록 후 재배포
  └ https://tenniswe.irunda.co.kr/.well-known/assetlinks.json 정상 응답 확인
```

> **참고**: 1차 배포가 안 된 상태에서 심사를 넣으면 심사관이 보는 실서비스 URL에 **인앱 탈퇴 / 댓글 신고 / 최신 개인정보처리방침**이 없어 거절됩니다. 2차 배포(SHA-256 반영)가 빠지면 앱 실행 시 **상단에 크롬 주소창이 노출**됩니다.

---

## 2. 패키징 방법 A (권장 · 설치 불필요): PWABuilder 웹

JDK나 Android Studio 설치 없이 브라우저에서 `.aab` 파일과 서명 키를 바로 생성할 수 있습니다.

1. [https://www.pwabuilder.com](https://www.pwabuilder.com) 접속
2. URL 입력란에 `https://tenniswe.irunda.co.kr` 입력 후 **Start**
3. 점검 결과 확인 후 **Package For Stores** → **Android** → **Generate Package** 선택
4. 옵션 입력표:

| 항목 | 입력값 |
| --- | --- |
| Package ID | `kr.co.irunda.tenniswe` |
| App name | `TennisWe` |
| Launcher name | `TennisWe` |
| Host | `tenniswe.irunda.co.kr` |
| Start URL | `/` |
| Theme color | `#0F766E` |
| Background color | `#F8FAFC` |
| Display mode | `standalone` |
| Orientation | `portrait` |
| Fallback behavior | `Custom Tabs` |
| Notification delegation | **Enable** (`true`) |
| Signing key | **New** (Key alias: `tenniswe-upload`) |
| App version / code | `1.0.0` / `1` |

5. **Download Package**로 `.zip` 다운로드
   - 내부의 `app-release-bundle.aab` 파일을 Play Console에 업로드합니다.
   - `signing.keystore`와 비밀번호 파일(`signing-key-info.txt`)은 **절대 Git에 커밋하지 말고** 안전한 곳(비밀번호 관리자/암호화 백업)에 보관하세요. (분실 시 앱 업데이트가 매우 번거로워집니다.)

---

## 3. 패키징 방법 B (CLI · 버전 관리): Bubblewrap CLI

로컬에서 직접 빌드하고 싶을 때는 준비해 둔 [`twa/twa-manifest.json`](../twa/twa-manifest.json)을 사용합니다.

```powershell
cd twa
npx @bubblewrap/cli update
npx @bubblewrap/cli build
```

- 첫 실행 시 JDK 17과 Android SDK Command-line Tools 자동 설치 여부를 묻습니다. 안내에 따라 설치하면 `twa/android.keystore`와 `twa/app-release-bundle.aab`가 생성됩니다.
- `.gitignore`에 `*.keystore`, `*.jks`, `/twa/*.aab`, `/twa/*.apk` 등이 제외되어 있어 실수로 커밋되지 않습니다.

---

## 4. Digital Asset Links (`assetlinks.json`) 검증

Play Console → **설정 → 앱 서명**에서 아래 2개의 SHA-256 지문을 복사합니다:
1. **앱 서명 키 인증서 (Play App Signing)** — Google Play를 통해 설치한 사용자에게 적용 (가장 중요!)
2. **업로드 키 인증서** — 로컬에서 직접 빌드한 `.apk` 테스트용

Vercel → **Project Settings → Environment Variables**에 추가한 뒤 **재배포(Redeploy)**합니다.

```env
TWA_PACKAGE_NAME=kr.co.irunda.tenniswe
TWA_SHA256_CERT_FINGERPRINTS=<Play 앱 서명 SHA-256>,<업로드 키 SHA-256>
```

재배포 후 브라우저에서 `https://tenniswe.irunda.co.kr/.well-known/assetlinks.json`에 접속해 빈 배열 `[]`이 아닌 아래와 같은 JSON이 보이는지 확인하세요:

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "kr.co.irunda.tenniswe",
      "sha256_cert_fingerprints": ["AA:BB:CC:..."]
    }
  }
]
```

추가로 Google [Statement List Tester](https://developers.google.com/digital-asset-links/tools/generator)에서 도메인(`https://tenniswe.irunda.co.kr`)과 패키지명(`kr.co.irunda.tenniswe`) 검증이 통과하는지 확인합니다.

---

## 5. Play Console 입력용 복붙 템플릿

### 5-1. 스토어 등록 정보
- **앱 이름 (최대 30자)**: `TennisWe (테니스위)`
- **간단한 설명 (최대 80자)**: `테니스 오픈채팅방·클럽 모집 공지, KDK·한울 대진표, 랭킹, 1/N 정산까지 한 번에!` *(49자)*
- **자세한 설명**:
  ```text
  테니스 오픈채팅방과 동호회 운영을 모바일 한 곳에서 간편하게 해결하세요.

  [주요 기능]
  • 모임 모집 & 카톡 공지 복사: 정회원 선착순, 자동 대기열 승격, 게스트 신청·승인 관리
  • 자동 대진표 생성: KDK, 한울, 밸런스, 고정 복식, 단식 라운드 자동 편성 및 실시간 점수 입력
  • 랭킹 & ELO 기록: 클럽 내 승률, 다승, ELO 레이팅 변화 추이 확인
  • 1/N 비용 정산 & 회비 장부: 코트비·볼비 자동 계산, 입금자명 대조 및 미납자 알림 문구 복사
  • 맞춤 게스트 알림 & 푸시: 관심 지역·반경·요일·NTRP 조건에 맞는 게스트 모집 및 대기 승격 알림
  • 지도 연동: 카카오맵 기반 코트 위치 확인 및 길찾기

  * 카카오톡 오픈채팅방에 링크를 공유하면 앱이 없는 게스트도 웹에서 바로 신청할 수 있습니다.
  * 로그인 없이 "데모 클럽 체험하기"로 모든 기능을 미리 체험해 볼 수 있습니다.
  ```
- **카테고리**: `스포츠`
- **지원 이메일**: `support@irunda.co.kr`
- **웹사이트**: `https://tenniswe.irunda.co.kr`
- **개인정보처리방침 URL**: `https://tenniswe.irunda.co.kr/privacy`
- **계정 및 데이터 삭제 URL**: `https://tenniswe.irunda.co.kr/account-deletion`

### 5-2. 그래픽 애셋 규격
| 항목 | 규격 | 준비 파일/권장 화면 |
| --- | --- | --- |
| 앱 아이콘 | 512×512 PNG (불투명 정사각형, 32비트) | `public/icons/icon-maskable-512.png` 사용 *(⚠️ `icon-512.png`는 둥근 모서리 투명 여백이 있어 사용 금지)* |
| 그래픽 이미지 (Feature Graphic) | 1024×500 PNG/JPEG | 틸(`#0F766E`) 배경 + TennisWe 로고 + 핵심 한 줄 카피 |
| 휴대전화 스크린샷 | 2~8장 (16:9 또는 9:16, 최소 320px) | 1) 홈 허브 · 게스트 모집 2) 모임 상세 · 선착순/대기열 3) KDK/한울 대진표 4) 랭킹/ELO 5) 1/N 정산/회비 |

### 5-3. 데이터 보안(Data Safety) 설문 답변표
- **데이터 암호화 전송 여부**: 예 (HTTPS/TLS)
- **계정 삭제 요청 방법 제공 여부**: 예 (앱 내 `내 프로필 → 계정 삭제(회원 탈퇴)` + 웹 URL `https://tenniswe.irunda.co.kr/account-deletion`)

| 데이터 유형 | 항목 | 수집 | 공유 | 선택/필수 | 목적 |
| --- | --- | --- | --- | --- | --- |
| 개인정보 | 이름/닉네임 | 예 | 아니요 | 필수 | 앱 기능, 계정 관리 |
| 개인정보 | 사용자 ID (카카오 OAuth 식별자) | 예 | 아니요 | 필수 | 앱 기능, 계정 관리 |
| 개인정보 | 전화번호 (뒤 4자리) | 예 | 아니요 | 선택 | 앱 기능(게스트 식별) |
| 금융정보 | 기타 금융정보 (정산/입금 계좌 안내용) | 예 | 아니요 | 선택 | 앱 기능(1/N 정산) |
| 위치 | 대략적/정확한 위치 (사용자가 직접 입력한 알림 관심 지역·지도 좌표/반경) | 예 | 아니요 | 선택 | 앱 기능(맞춤 게스트 알림) |
| 앱 활동 | 앱 상호작용 (모임 참석, 경기 점수, 댓글 신고) | 예 | 아니요 | 필수 | 앱 기능, 분석 |
| 앱 활동 | 기타 사용자 제작 콘텐츠 (모임 댓글, 클럽 공지) | 예 | 아니요 | 선택 | 앱 기능 |
| 앱 정보 및 성능 | 진단/기타 앱 성능 데이터 (Vercel Analytics / Speed Insights) | 예 | 아니요 | 필수 | 분석 |
| 기기 또는 기타 ID | 기기/기타 ID (Web Push 구독 토큰) | 예 | 아니요 | 선택 | 앱 기능(알림 발송) |

> **참고**: GPS 권한은 사용하지 않으며, 위치 정보는 이용자가 **맞춤 게스트 알림 조건에 직접 지정한 지역/반경 좌표**에 한합니다.

### 5-4. 앱 액세스 권한(App Access) 심사관 안내문 (복붙용)
- 선택 항목: **일부 또는 전체 기능에 제한이 있음 (All or some functionality is restricted)** 또는 로그인 없는 체험 가능 안내 추가

**English (권장 함께 기재):**
```text
TennisWe uses Kakao OAuth login for club management features. Because reviewers may not have a Korean Kakao account, full interactive features can be tested without login using Demo Mode:

1. Open the app home screen.
2. Scroll to the club card or tap "데모 클럽 체험하기" (Try Demo Club).
3. Inside the demo club ("강남 랠리방"), you can switch roles using the top switcher ("운영진" Admin / "정회원" Member / "게스트" Guest / "비로그인" Anonymous).
4. You can test session creation/joining, waitlist promotion, KDK/Hanul bracket generation, score recording, ELO ranking, 1/N settlement, session comments, and comment reporting without signing in.

Note: In-app account deletion ("내 프로필 → 계정 삭제(회원 탈퇴)") and web account deletion (https://tenniswe.irunda.co.kr/account-deletion) are available to authenticated users.
```

**한국어:**
```text
TennisWe는 클럽 운영 기능에 카카오 소셜 로그인(OAuth)을 사용합니다. 카카오 계정이 없는 경우에도 홈 화면의 "데모 클럽 체험하기"를 누르면 로그인 없이 모든 주요 기능을 테스트할 수 있습니다.
상단 시점 전환 바(운영진 / 정회원 / 게스트 / 비로그인)를 통해 모임 신청·대기 승격, KDK/한울 대진표, 점수 입력, 랭킹/ELO, 1/N 정산, 댓글 작성 및 신고를 모두 확인할 수 있습니다.
로그인 회원의 계정 즉시 삭제는 앱 내 "내 프로필 → 계정 삭제(회원 탈퇴)" 및 https://tenniswe.irunda.co.kr/account-deletion 에서 가능합니다.
```

### 5-5. 콘텐츠 등급(IARC) & UGC 정책 체크
- 카테고리: **소셜/커뮤니케이션 또는 기타 유틸리티/스포츠** (사용자 간 댓글 소통 가능 항목 `예`)
- 폭력/성인/도박/약물: 모두 **아니요**
- 금전 거래/인앱 결제: **아니요** (오프라인 코트비·볼비 1/N 계산 보조 도구만 제공)
- UGC 관리: 앱 내 댓글 **신고** 기능 및 운영진/관리자 **삭제** 기능 제공(`예`)

---

## 6. 실기기 최종 검증 체크리스트

내부 테스트/비공개 테스트 트랙으로 Android 기기에 설치한 뒤 아래 항목을 확인하세요.

- [ ] 앱 실행 시 **상단 크롬 주소창이 보이지 않는지** 확인 (보이면 `assetlinks.json` SHA-256 지문 및 패키지명 재확인)
- [ ] 카카오 오픈채팅방 등에서 `https://tenniswe.irunda.co.kr/...` 링크 클릭 시 **앱으로 바로 열리는지** 확인
- [ ] 카카오 로그인 실행 → 인증 완료 후 **앱 내부로 매끄럽게 복귀하고 로그인 상태가 유지되는지** 확인
- [ ] 푸시 알림 권한 허용 및 **테스트 발송** 수신 확인
- [ ] 기기 설정에서 알림 권한을 차단한 상태에서 **앱 설정 안내 문구**(`기기 설정 > 애플리케이션 > TennisWe > 알림`)가 표시되는지 확인
- [ ] 비행기 모드에서 한국어 `/offline` 화면과 재시도 버튼이 표시되는지 확인
- [ ] 모임 상세에서 **타인 댓글 신고** 제출 및 `신고됨` 배지 표시 확인
- [ ] 테스트 계정으로 **내 프로필 → 계정 삭제(회원 탈퇴)** 정상 동작 확인
