import type { MealInput, MealMissionItemInput } from '../types';

const TITLE_SEPARATOR = ' + ';

/** 메뉴 줄 이름을 이어 제목을 만든다. 닭봉, 국물 → "닭봉 + 국물" */
export function joinMenuNames(items: Array<Pick<MealMissionItemInput, 'name'>>) {
  return items.map((item) => item.name.trim()).filter(Boolean).join(TITLE_SEPARATOR);
}

/** "닭봉2개", "무나물!!!"을 "닭봉", "무나물"과 같은 메뉴로 보기 위한 비교용 이름 */
function comparableName(name: string) {
  return name.replace(/\s/g, '').replace(/\d.*$/, '').replace(/[!~.?]+$/, '');
}

function isSameMenu(a: string, b: string) {
  return a.trim() === b.trim() || (comparableName(a) !== '' && comparableName(a) === comparableName(b));
}

/**
 * 저장된 식사를 "메뉴 한 줄씩" 입력하는 폼에 맞게 바꾼다.
 * 예전에 "국물 + 닭봉"처럼 제목에 직접 적은 기록도 줄로 나누고, 보관 위치는 같은 이름의 줄에 붙인다.
 * 제목이 줄 이름을 이은 것과 다르면 직접 고친 제목으로 보고 그대로 둔다.
 */
export function toMenuRowsInput(input: MealInput): MealInput {
  if (input.slot === 'snack') return input;

  const title = input.menu_name.trim();
  // 제목 전체에 보관 위치를 적어둔 기록은 어느 메뉴의 위치인지 알 수 없어 나누지 않는다.
  const hasWholeTitleItem = input.items.some((item) => item.name.trim() === title);
  const items = hasWholeTitleItem ? input.items : splitIntoRows(title, input.items);

  return { ...input, items, is_title_edited: joinMenuNames(items) !== title };
}

function splitIntoRows(title: string, items: MealMissionItemInput[]) {
  const names = title.split('+').map((part) => part.trim()).filter(Boolean);
  // 메뉴와 겹치는 이름이 하나도 없으면 "이브 특식"처럼 직접 쓴 제목이다.
  const isCustomTitle = items.some((item) => item.name.trim()) && !names.some((name) => (
    items.some((item) => isSameMenu(item.name, name))
  ));
  if (isCustomTitle) return items;

  const restItems = [...items];
  const rows = names.map((name) => {
    const itemIndex = restItems.findIndex((item) => isSameMenu(item.name, name));
    if (itemIndex < 0) {
      return { name, location: '', storage_tags: [], prep: '', prep_tags: [], amount: '' };
    }
    const [item] = restItems.splice(itemIndex, 1);
    return { ...item, name };
  });
  return [...rows, ...restItems];
}
