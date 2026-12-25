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

/** "고기 싱싱고", "잡채(데우는 법은 메모)", "계란은 여보가"처럼 메뉴 이름 뒤에 말을 덧붙인 것 */
function isMenuWithComment(text: string, menu: string) {
  if (!text.startsWith(menu)) return false;
  return /^(\s*\(|(은|는|이|가|을|를|도)?\s+\S)/.test(text.slice(menu.length));
}

/** "국물"과 "국뭍"처럼 받침 하나만 잘못 적은 것 */
function isFinalConsonantTypo(a: string, b: string) {
  if (a.length !== b.length || a.length < 2) return false;
  const differences = [...a].flatMap((char, index) => (char === b[index] ? [] : [[char, b[index]]]));
  if (differences.length !== 1) return false;
  // 한글 글자는 첫소리와 가운뎃소리가 같으면 28개씩 이어서 놓여 있다.
  const [first, second] = differences[0].map((char) => char.charCodeAt(0) - 0xac00);
  return [first, second].every((code) => code >= 0 && code < 11172)
    && Math.floor(first / 28) === Math.floor(second / 28);
}

/**
 * 저장된 이름과 구성을 메뉴 한 줄씩으로 합친다. 같은 메뉴의 보관 위치는 그 줄에 붙이고,
 * 이름 뒤에 덧붙인 말은 사라지지 않게 comments로 돌려준다.
 */
function toMenuRows<T extends MenuRow>(menuName: string, items: T[]) {
  const comments: string[] = [];
  const names = splitMenuNames(menuName);
  const rows: Array<MenuRow & Partial<T>> = names.map((name) => ({ name, storage_tags: [] } as unknown as MenuRow & Partial<T>));
  const extraRows: Array<MenuRow & Partial<T>> = [];

  items
    .filter((item) => item.name.trim() && !isWholeMenuItem(item, menuName))
    .flatMap((item) => {
      const itemNames = splitMenuNames(item.name);
      return itemNames.length > 1 ? itemNames.map((name) => ({ ...item, name })) : [item];
    })
    .forEach((item) => {
      const itemName = item.name.trim();
      let index = names.findIndex((name) => name === itemName);
      if (index < 0) index = names.findIndex((name) => isSameMenu(name, itemName));
      if (index < 0) {
        index = names.findIndex((name) => isMenuWithComment(itemName, name));
        if (index >= 0) comments.push(itemName);
      }
      if (index < 0) index = names.findIndex((name) => isFinalConsonantTypo(name, itemName));
      if (index < 0) {
        extraRows.push(item);
        return;
      }
      rows[index] = {
        ...item,
        ...rows[index],
        storage_tags: Array.from(new Set([...rows[index].storage_tags, ...item.storage_tags])),
      };
    });

  return { rows: [...rows, ...extraRows], comments };
}

/** 메뉴 이름 뒤에 덧붙인 말을 메모에 잇는다. 이미 메모에 있으면 다시 적지 않는다. */
export function addMenuComments(note: string, comments: string[]) {
  return [note.trim(), ...comments.filter((comment) => !note.includes(comment))].filter(Boolean).join(' / ');
}

/** 카드에 보여줄 메뉴 줄, 덧붙인 말, 어느 메뉴 것인지 알 수 없는 보관 위치 */
export function getMenuDisplay(menuName: string, items: MenuRow[]) {
  const sharedStorage: StorageTag[] = items
    .filter((item) => isWholeMenuItem(item, menuName) || !item.name.trim())
    .flatMap((item) => item.storage_tags);
  const { rows, comments } = toMenuRows(menuName, items);
  return { rows: rows as MenuRow[], comments, sharedStorage };
}

/** 저장된 식사를 메뉴를 한 줄씩 적는 폼에 맞게 바꾼다. */
export function toMenuRowsInput(input: MealInput): MealInput {
  if (input.slot === 'snack') return input;
  // 여러 메뉴에 한꺼번에 표시한 보관 위치가 사라지지 않게, 이런 기록은 한 줄로 둔다.
  if (input.items.some((item) => isWholeMenuItem(item, input.menu_name))) {
    return { ...input, menu_name: joinMenuNames(input.items) };
  }
  const { rows, comments } = toMenuRows(input.menu_name, input.items);
  const items = rows.map((row) => ({
    location: '',
    prep: '',
    prep_tags: [],
    amount: '',
    ...row,
  }));
  return { ...input, items, menu_name: joinMenuNames(items), note: addMenuComments(input.note, comments) };
}
