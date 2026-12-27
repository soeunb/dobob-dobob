# TRD: 기술 조건

## 구성

| 부분 | 사용하는 것 |
| --- | --- |
| 화면 | React 18, TypeScript, Vite 5 |
| 로그인, DB, 실시간 | Supabase |
| 알림 | Web Push, Supabase Edge Functions, pg_cron |
| 배포 | Vercel. `main`에 merge하면 자동 배포 |

상태 관리 라이브러리는 쓰지 않는다. 화면 상태는 대부분 `src/App.tsx`에 있다.

## 데이터

| 테이블 | 내용 |
| --- | --- |
| `profiles` | 사용자 이름 |
| `households`, `household_members` | 우리집, 초대코드, 멤버 |
| `meal_missions`, `meal_mission_items` | 식사와 그 안의 메뉴 |
| `menu_templates`, `menu_template_items` | 즐겨찾기 |
| `fridge_memos`, `memo_reminders` | 메모와 알림 시간 |
| `push_subscriptions` | 알림을 켠 기기 |
| `menu_icons` | 직접 바꾼 메뉴 그림 |
| `recipes` | 레시피북 |

## 꼭 지킬 조건

- 우리집 데이터는 그 집의 멤버만 볼 수 있다. DB의 RLS 정책으로 막고, 새 테이블에도 똑같이 적용한다.
- 비밀 키는 Supabase에만 둔다. `VITE_`로 시작하는 값은 누구나 볼 수 있다.
- DB는 `supabase/migrations`에 SQL을 추가해서 바꾼다. 기존 기록을 지우지 않는다.
- 폭 320px 폰에서도 깨지지 않는다.
- 저장에 실패하면 사용자에게 알린다.

## 알림 조건

- 아이폰은 iOS 16.4 이상에서 홈 화면에 추가한 앱만 받을 수 있다.
- 안드로이드는 크롬에서 받을 수 있다.
- 예약 작업이 1분마다 확인하므로 정한 시간보다 조금 늦을 수 있다.

## 알고 있는 약점

- 식사를 수정하면 메뉴를 지운 뒤 다시 넣는다. 넣기에 실패하면 메뉴가 사라질 수 있고, 화면에는 저장된 것처럼 보인다.
- 자동 테스트가 없다. 지금은 가짜 데이터로 직접 확인한다.
- `src/App.tsx`가 3,500줄 정도로 길다. 관련 기능을 고칠 때 조금씩 나눈다.
