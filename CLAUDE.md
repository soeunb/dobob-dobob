# 도밥도밥 작업 안내

같이 사는 사람끼리 식사, 간식, 냉장고 메모를 함께 보는 모바일 웹앱. 부부, 룸메이트, 부모와 자녀를 모두 포함하니 문구에서 관계를 정해두지 않는다. React 18, Vite 5, TypeScript, Supabase, Vercel.

이 저장소는 Claude 앱(폰)과 맥북의 Claude Code가 번갈아 작업한다. 대화는 이어지지 않으니 `HANDOFF.md`로 인수인계한다.

제품 문서는 필요할 때 읽는다.

- `docs/PRD.md`: 왜 만드는지, 만들지 않는 것
- `docs/TRD.md`: 기술 조건과 약점
- `docs/USER_STORIES.md`: 사용자가 쓰는 장면
- `docs/TASKS.md`: 할 일과 순서

## 시작할 때

1. `git fetch` 후 최신 `origin/main`의 `HANDOFF.md`를 읽는다.
2. 열려 있는 PR과 원격 브랜치를 확인한다. 하던 작업이 있으면 그 브랜치의 `HANDOFF.md`도 읽는다.
3. 커밋하지 않은 변경이 있으면 지우거나 덮어쓰지 말고 먼저 물어본다.
4. 새 작업은 `origin/main`에서 새 브랜치를 만들어 시작한다. 이어서 하는 작업은 원래 브랜치를 쓴다.

## 끝낼 때

1. `HANDOFF.md`를 지금 상태로 고친다. 기록을 쌓지 말고, 끝난 일은 지우고 "최근에 끝낸 일"은 5개까지만 둔다. 할 일이 끝나거나 새로 생기면 `docs/TASKS.md`도 고친다.
2. 코드와 같은 브랜치에 커밋하고 push한다. 다 못 끝냈어도 push한다. push하지 않으면 다른 쪽에서 볼 수 없다.

## 작업 규칙

- `main`에 직접 push하거나 PR을 merge하지 않는다. merge는 사용자가 한다.
- 커밋은 기능 단위로 나누고 `feat:`, `fix:`, `chore:`, `docs:` 뒤에 한국어로 쓴다.
- DB를 바꾸는 SQL은 실행 전에 먼저 보여준다. 실제 기록은 목록을 보여주고 허락받기 전에 고치거나 지우지 않는다.
- 화면을 바꾸면 가짜 데이터로 직접 띄워보고, 바뀐 모습을 이미지로 보여준다. 폭 320px에서도 확인한다.
- 디자인을 고를 때는 추천안을 하나 정해 이유와 함께 말한다.
- 설명은 짧고 쉬운 한국어로 한다.

이 저장소는 공개되어 있다. 비밀 키, 실제 초대코드, 이메일, 가족 이름, 실제 식사 기록을 커밋하지 않는다. 예시 초대코드는 `#ABC123`을 쓴다. `setup-push.local.sql`에는 비밀 값이 있으니 열거나 출력하지 않는다.

## 디자인

- 배경은 순백(`#fff`). 베이지를 쓰지 않는다.
- 선은 색이 있는 크레용 질감. 그림 안을 색칠하지 않는다. 주요 버튼(`btn-solid`)만 예외다.
- 그림자, 그라데이션, 얼굴, 의인화, 검은 외곽선을 쓰지 않는다.
- 글씨체는 온글잎 박다현체.
- 비어 있는 화면은 "없는 것"만 점선으로 그린다.
- 하단 메뉴는 인스타그램처럼 떠 있고 스크롤에 따라 작아졌다 커진다. 화면 아래에 붙은 바로 바꾸지 않는다.
- 메뉴 이름을 `+`로 이어 보여주지 않는다. 메뉴마다 그림과 이름을 따로 보여준다.
- 김밥 그림은 재료를 위에 올린다.
- 보관 위치 순서는 냉장, 냉동, 실온. 고른 것만 색이 들어온다.
- 즐겨찾기 목록에는 보관 위치를 표시하지 않는다. 불러온 뒤 입력 화면에서 메뉴마다 표시한다.

## 코드 위치

- `src/App.tsx`, `src/styles.css`: 화면 대부분
- `src/lib/store.ts`: Supabase 읽기와 쓰기
- `src/lib/menu-rows.ts`: 메뉴 이름과 준비 항목을 한 줄씩 합치기
- `src/lib/favorites.ts`: 똑같은 즐겨찾기 묶기
- `src/lib/food-icon.ts`, `menu-icon.ts`: 메뉴 이름으로 그림 고르기, 직접 바꾼 그림
- `src/lib/back-steps.ts`: 밀어서 뒤로 가기
- `src/lib/push.ts`, `supabase/functions/`: 알림
- `public/icons/crayon/`: 크레용 그림. `ui`에 추가하면 `src/lib/crayon-images.ts`와 `src/components/CrayonIcon.tsx`에도 추가한다.

## 확인

- `npm run dev`로 띄우고 `npm run build`로 타입과 빌드를 확인한다.
- 빌드하면 `tsconfig.tsbuildinfo`가 바뀐다. 커밋 전에 `git checkout tsconfig.tsbuildinfo`로 되돌린다.
