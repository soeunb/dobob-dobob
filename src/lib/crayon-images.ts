import type { FoodIcon } from './food-icon';

const CRAYON_ICON_BASE = '/icons/crayon';
/** 연결이 느려도 이 시간이 지나면 화면부터 보여준다. */
const UI_IMAGE_WAIT_MS = 2500;

/** 테두리, 버튼, 메뉴 그림. public/icons/crayon/ui에 파일을 추가하면 여기에도 추가한다. */
const UI_IMAGES = [
  'act-edit',
  'act-trash',
  'bell',
  'btn-solid',
  'card-blue',
  'card-green',
  'card-orange',
  'card-red',
  'card-violet',
  'card-yellow',
  'empty-meal',
  'empty-memo',
  'empty-snack',
  'frame-add',
  'frame-input',
  'frame-nav',
  'line-divider',
  'line-tab-active',
  'menu',
  'nav-family',
  'nav-history',
  'nav-home',
  'nav-settings',
  'nav-star',
  'next',
  'pill-blue',
  'pill-gray',
  'pill-green',
  'pill-orange',
  'pill-red',
  'pill-violet',
  'pill-yellow',
  'plus',
  'prev',
  'ring-active',
  'ring-family',
  'ring-history',
  'ring-settings',
  'ring-star',
  'search',
  'star-off',
  'star-on',
  'storage-freezer',
  'storage-freezer-off',
  'storage-fridge',
  'storage-fridge-off',
  'storage-room',
  'storage-room-off',
];

// 참조를 들고 있어야 브라우저가 받아둔 그림을 버리지 않는다.
const loadedImages = new Map<string, HTMLImageElement>();

function preloadImage(src: string): Promise<void> {
  if (loadedImages.has(src)) return Promise.resolve();
  const image = new Image();
  loadedImages.set(src, image);
  image.src = src;
  return image.decode().catch(() => {
    // 실패한 그림은 다음에 다시 받을 수 있게 둔다. 화면은 그대로 보여준다.
    loadedImages.delete(src);
  });
}

/** 테두리가 글씨보다 늦게 뜨지 않도록, 앱이 켜지자마자 화면 그림을 한꺼번에 받는다. */
export const crayonUiReady: Promise<unknown> = Promise.race([
  Promise.all(UI_IMAGES.map((name) => preloadImage(`${CRAYON_ICON_BASE}/ui/${name}.webp`))),
  new Promise((resolve) => setTimeout(resolve, UI_IMAGE_WAIT_MS)),
]);

/** 다른 탭에서 쓸 음식 그림을 미리 받아둔다. */
export function preloadFoodIcons(icons: Iterable<FoodIcon>) {
  new Set(icons).forEach((icon) => {
    preloadImage(`${CRAYON_ICON_BASE}/food-small/${icon}.webp`);
    preloadImage(`${CRAYON_ICON_BASE}/food/${icon}.webp`);
  });
}
