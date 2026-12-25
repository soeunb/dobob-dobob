import type { MealInput, MealMissionItemInput, StorageTag } from '../types';

type MenuRow = Pick<MealMissionItemInput, 'name' | 'storage_tags'>;

/** 메뉴 이름을 이어 저장용 이름(menu_name)을 만든다. 화면에는 메뉴를 하나씩 나눠서 보여준다. */
export function joinMenuNames(items: Array<Pick<MealMissionItemInput, 'name'>>) {
  return items.map((item) => item.name.trim()).filter(Boolean).join(' + ');
}

export function splitMenuNames(menuName: string) {
  return menuName.split('+').map((name) => name.trim()).filter(Boolean);
}

/** "닭봉2개", "무나물!!!"을 "닭봉", "무나물"과 같은 메뉴로 보기 위한 비교용 이름 */
export function comparableName(name: string) {
  return name.replace(/\s/g, '').replace(/\d.*$/, '').replace(/[!~.?]+$/, '');
}

function isSameMenu(a: string, b: string) {
  return a.trim() === b.trim() || (comparableName(a) !== '' && comparableName(a) === comparableName(b));
}

/** "국물 + 닭봉"처럼 이름 하나에 여러 메뉴를 적고 보관 위치를 표시하면, 어느 메뉴의 위치인지 알 수 없다. */
function isWholeMenuItem(item: Pick<MealMissionItemInput, 'name'>, menuName: string) {
  return item.name.trim() === menuName.trim() && splitMenuNames(menuName).length > 1;
}

/** 저장된 이름과 구성을 메뉴 한 줄씩으로 합친다. 이름이 같은 구성의 보관 위치는 그 줄에 붙인다. */
function toMenuRows<T extends MenuRow>(menuName: string, items: T[]): Array<MenuRow & Partial<T>> {
  const restItems = items
    .filter((item) => !isWholeMenuItem(item, menuName))
    .flatMap((item) => {
      const names = splitMenuNames(item.name);
      return names.length > 1 ? names.map((name) => ({ ...item, name })) : [item];
    });
  const rows = splitMenuNames(menuName).map((name) => {
    const itemIndex = restItems.findIndex((item) => isSameMenu(item.name, name));
    if (itemIndex < 0) return { name, storage_tags: [] };
    const [item] = restItems.splice(itemIndex, 1);
    return { ...item, name };
  });
  return [...rows, ...restItems.filter((item) => item.name.trim())] as Array<MenuRow & Partial<T>>;
}

/** 카드에 보여줄 메뉴 줄과, 어느 메뉴 것인지 알 수 없는 보관 위치 */
export function getMenuDisplay(menuName: string, items: MenuRow[]) {
  const sharedStorage: StorageTag[] = items
    .filter((item) => isWholeMenuItem(item, menuName) || !item.name.trim())
    .flatMap((item) => item.storage_tags);
  return { rows: toMenuRows(menuName, items) as MenuRow[], sharedStorage };
}

/** 저장된 식사를 메뉴를 한 줄씩 적는 폼에 맞게 바꾼다. */
export function toMenuRowsInput(input: MealInput): MealInput {
  if (input.slot === 'snack') return input;
  // 여러 메뉴에 한꺼번에 표시한 보관 위치가 사라지지 않게, 이런 기록은 한 줄로 둔다.
  if (input.items.some((item) => isWholeMenuItem(item, input.menu_name))) {
    return { ...input, menu_name: joinMenuNames(input.items) };
  }
  const items = toMenuRows(input.menu_name, input.items).map((row) => ({
    location: '',
    prep: '',
    prep_tags: [],
    amount: '',
    ...row,
  }));
  return { ...input, items, menu_name: joinMenuNames(items) };
}
