import type { MenuTemplate } from '../types';
import { addMenuComments, comparableName, getMenuDisplay, splitMenuNames } from './menu-rows';

/** 목록에 하나로 보여줄 즐겨찾기와, 내용이 같아서 함께 묶인 즐겨찾기의 id */
export type FavoriteGroup = { template: MenuTemplate; ids: string[] };

export function favoriteMenuNames(template: MenuTemplate) {
  return getMenuDisplay(template.menu_name, template.items).rows.map((row) => row.name);
}

function toKey(names: string[]) {
  return names.map((name) => comparableName(name) || name.trim()).sort().join('|');
}

/** "소고기 + 국물"과 "국물 + 소고기"는 같은 메뉴다. */
export function isSameMenuSet(a: string, b: string) {
  return toKey(splitMenuNames(a)) === toKey(splitMenuNames(b));
}

/** 메뉴 이름만 다시 적은 메모("국물")는 위에 이미 보이므로 보여주지 않는다. */
export function favoriteNote(template: MenuTemplate) {
  const { rows, comments } = getMenuDisplay(template.menu_name, template.items);
  const note = template.note.trim();
  // "5그램", "잡채 1. 데운다"처럼 이름 말고 다른 내용이 있으면 남겨야 하므로, 글자를 빼지 않고 비교한다.
  const plain = (text: string) => text.replace(/[\s!]/g, '');
  const names = new Set(rows.map((row) => plain(row.name)));
  const words = note.split(/[,+·\n]/).map(plain).filter(Boolean);
  return addMenuComments(words.every((word) => names.has(word)) ? '' : note, comments);
}

/** 이 즐겨찾기에만 적힌 정보. 메모, 준비법, 양 */
function favoriteDetails(template: MenuTemplate) {
  return new Set([
    favoriteNote(template),
    ...template.items.flatMap((item) => (
      [...item.prep_tags, item.location, item.prep, item.amount]
        .filter(Boolean)
        .map((detail) => `${comparableName(item.name)}:${detail}`)
    )),
  ].filter(Boolean));
}

function storageCount(template: MenuTemplate) {
  return template.items.reduce((count, item) => count + item.storage_tags.length, 0)
    || template.storage_tags?.length
    || 0;
}

/**
 * 똑같은 즐겨찾기를 하나로 묶는다. 저장된 기록은 지우지 않는다.
 * 메모가 서로 다르면 가려지는 내용이 생기므로 따로 보여준다.
 * 보관 위치는 목록에 보이지 않으니, 그것만 다르면 보관 위치가 더 많이 적힌 것을 대표로 쓴다.
 */
export function groupFavorites(templates: MenuTemplate[]): FavoriteGroup[] {
  const groups: Array<FavoriteGroup & { key: string; details: Set<string>; order: number }> = [];
  const candidates = templates
    .map((template, order) => ({
      template,
      order,
      key: toKey(favoriteMenuNames(template)),
      details: favoriteDetails(template),
    }))
    // 정보가 많은 것이 대표가 되게 먼저 본다.
    .sort((a, b) => (
      b.details.size - a.details.size
      || storageCount(b.template) - storageCount(a.template)
      || a.order - b.order
    ));

  candidates.forEach(({ template, order, key, details }) => {
    const group = groups.find((item) => (
      item.key === key && [...details].every((detail) => item.details.has(detail))
    ));
    if (group) {
      group.ids.push(template.id);
      group.order = Math.min(group.order, order);
    } else {
      groups.push({ template, ids: [template.id], key, details, order });
    }
  });

  return groups
    .sort((a, b) => a.order - b.order)
    .map(({ template, ids }) => ({ template, ids }));
}
