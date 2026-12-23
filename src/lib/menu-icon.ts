import { createContext, useContext } from 'react';
import { getFoodIcon } from './food-icon';
import type { FoodIcon } from './food-icon';
import { isKnownFoodIcon } from './food-icon-catalog';

/** 메뉴명 → 직접 고른 그림. 여기 없는 메뉴는 이름을 보고 자동으로 고른다. */
export type MenuIconMap = Record<string, FoodIcon>;

export function pickedIcon(icons: MenuIconMap, menuName: string): FoodIcon | undefined {
  const icon = icons[menuName.trim()];
  return isKnownFoodIcon(icon) ? icon : undefined;
}

export function resolveMenuIcon(icons: MenuIconMap, menuName: string, kind: 'meal' | 'snack' = 'meal'): FoodIcon {
  return pickedIcon(icons, menuName) ?? getFoodIcon(menuName, kind);
}

/** 메뉴가 여러 개일 때 대표로 보여줄 그림. 고기, 생선 같은 주된 메뉴를 고르고, 그 메뉴에 직접 고른 그림이 있으면 그걸 쓴다. */
export function resolveMainMenuIcon(icons: MenuIconMap, menuNames: string[], kind: 'meal' | 'snack' = 'meal'): FoodIcon {
  const mainIcon = getFoodIcon(menuNames.join(' + '), kind);
  const mainName = menuNames.find((name) => getFoodIcon(name, kind) === mainIcon);
  return mainName ? resolveMenuIcon(icons, mainName, kind) : mainIcon;
}

export const MenuIconContext = createContext<MenuIconMap>({});

export function useMenuIcon() {
  const icons = useContext(MenuIconContext);
  return (menuName: string, kind?: 'meal' | 'snack') => resolveMenuIcon(icons, menuName, kind);
}
