import type { FoodIcon as FoodIconName } from '../lib/food-icon';

const CRAYON_ICON_BASE = '/icons/crayon';
/** 이 크기 이하에서는 선이 굵은 작은 그림을 쓴다. */
const SMALL_ICON_MAX_SIZE = 48;

export type UiIconName =
  | 'act-edit'
  | 'act-trash'
  | 'bell'
  | 'empty-meal'
  | 'empty-memo'
  | 'empty-snack'
  | 'menu'
  | 'nav-family'
  | 'nav-history'
  | 'nav-home'
  | 'nav-settings'
  | 'nav-star'
  | 'next'
  | 'plus'
  | 'prev'
  | 'search'
  | 'star-off'
  | 'star-on'
  | 'storage-freezer'
  | 'storage-freezer-off'
  | 'storage-fridge'
  | 'storage-fridge-off'
  | 'storage-room'
  | 'storage-room-off';

export function UiIcon({ name, size = 24 }: { name: UiIconName; size?: number }) {
  return (
    <img
      src={`${CRAYON_ICON_BASE}/ui/${name}.webp`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

export function FoodIcon({ icon, size = 58, className }: { icon: FoodIconName; size?: number; className?: string }) {
  const folder = size <= SMALL_ICON_MAX_SIZE ? 'food-small' : 'food';
  return (
    <img
      className={className}
      src={`${CRAYON_ICON_BASE}/${folder}/${icon}.webp`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}
