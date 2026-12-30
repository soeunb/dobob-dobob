# 인수인계

마지막 수정: 2026-12-30, Claude 앱

## 지금 하는 일

없음

## 사용자가 직접 할 일

완료 여부를 아직 확인하지 못했다. 관련 작업을 하기 전에 물어본다.

- 그림 바꾸기: Supabase SQL Editor에서 `supabase/migrations/20261223_010000_menu_icons.sql` 실행
- 우리집 나가기와 회원 탈퇴: Supabase SQL Editor에서 `supabase/migrations/20261230_010000_leave_home_and_delete_account.sql` 실행. 실행 전에는 버튼을 누르면 "아직 준비 중"이라고 나온다. 진짜 계정이 아니라 연습용 계정으로 확인한다.
- 메모 알림:
  1. 맥북에서 `npm run setup:push`
  2. Vercel에 `VITE_VAPID_PUBLIC_KEY`를 넣고 다시 배포
  3. `setup-push.local.sql`을 Supabase SQL Editor에서 실행
  4. 폰마다 설정 탭에서 알림 켜기. 아이폰은 홈 화면에 추가한 앱에서만 된다.

## 다음에 할 만한 일

`docs/TASKS.md`를 본다. 사용자가 하자고 하면 시작한다.

## 실제 폰에서 확인할 것

- 밀어서 뒤로 가기와 하단 메뉴 움직임
- 냉장·냉동 버튼을 누를 때 튀는 정도
- 아이폰과 안드로이드에서 메모 알림 받기

## 최근에 끝낸 일

- 우리집 나가기, 회원 탈퇴
- #15 식사와 즐겨찾기를 저장하다 끊겨도 메뉴가 사라지지 않게 수정
- #14 화면의 "가족방"을 "우리집"으로 변경
- #13 제품 문서 추가: `docs/`
- #12 작업 규칙과 인수인계 문서 추가
