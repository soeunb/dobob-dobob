import { useEffect, useRef } from 'react';

/**
 * 화면을 옆으로 밀거나 뒤로 가기를 눌렀을 때 앱 안의 이전 화면으로 돌아가게 한다.
 * 들어간 깊이만큼 브라우저 기록을 쌓아두므로, 아이폰의 밀어서 뒤로 가기를 그대로 쓴다.
 */

/** false를 돌려주면 지금 화면에 머문다. */
type GoBack = () => boolean | void;
type Step = { goBack: () => boolean | void };

const steps: Step[] = [];
/** 새로고침 전에 쌓인 기록은 0층으로 본다. */
let baseStep = readHistoryStep();
let historyDepth = 0;
let isTraversing = false;
let isSyncScheduled = false;

function readHistoryStep(): number {
  return Number(window.history.state?.dobabStep) || 0;
}

/** 탭을 옮길 때처럼 한 화면이 닫히고 다른 화면이 열리면, 둘을 모아 깊이가 달라진 만큼만 움직인다. */
function scheduleSync() {
  if (isSyncScheduled) return;
  isSyncScheduled = true;
  queueMicrotask(() => {
    isSyncScheduled = false;
    syncHistory();
  });
}

function syncHistory() {
  if (isTraversing) return;
  while (historyDepth < steps.length) {
    historyDepth += 1;
    window.history.pushState({ dobabStep: baseStep + historyDepth }, '');
  }
  if (historyDepth > steps.length) {
    // 저장이나 닫기 버튼으로 나왔을 때, 쌓아둔 기록도 같이 되돌린다.
    isTraversing = true;
    window.history.go(steps.length - historyDepth);
  }
}

window.history.scrollRestoration = 'manual';
window.addEventListener('popstate', () => {
  isTraversing = false;
  historyDepth = readHistoryStep() - baseStep;
  if (historyDepth < 0) {
    baseStep += historyDepth;
    historyDepth = 0;
  }
  while (steps.length > historyDepth) {
    if (steps[steps.length - 1].goBack() === false) break;
    steps.pop();
  }
  syncHistory();
});

/** isOpen인 동안 이 화면을 한 층으로 친다. 뒤로 가면 goBack을 부른다. */
export function useBackStep(isOpen: boolean, goBack: GoBack) {
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;

  useEffect(() => {
    if (!isOpen) return undefined;
    const step: Step = { goBack: () => goBackRef.current() };
    steps.push(step);
    scheduleSync();
    return () => {
      const index = steps.indexOf(step);
      if (index >= 0) steps.splice(index, 1);
      scheduleSync();
    };
  }, [isOpen]);
}
