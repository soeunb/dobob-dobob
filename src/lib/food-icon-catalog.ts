import { getFoodIcons } from './food-icon';
import type { FoodIcon } from './food-icon';

export type FoodIconOption = { icon: FoodIcon; label: string };

/** 그림 고르기 창에 보여줄 순서 */
export const FOOD_ICON_CATEGORIES: Array<{ label: string; options: FoodIconOption[] }> = [
  {
    label: '밥·면',
    options: [
      { icon: 'gimbap', label: '김밥' },
      { icon: 'gimbap-beef', label: '소고기김밥' },
      { icon: 'gimbap-cheese', label: '치즈김밥' },
      { icon: 'gimbap-beef-cheese', label: '소고기치즈' },
      { icon: 'gimbap-anchovy', label: '멸치김밥' },
      { icon: 'gimbap-carrot', label: '당근김밥' },
      { icon: 'gimbap-tuna', label: '참치김밥' },
      { icon: 'gimbap-kimchi', label: '김치김밥' },
      { icon: 'gimbap-ham', label: '햄김밥' },
      { icon: 'gimbap-egg', label: '계란김밥' },
      { icon: 'gimbap-shrimp', label: '새우김밥' },
      { icon: 'gimbap-donkatsu', label: '돈까스김밥' },
      { icon: 'gimbap-veggie', label: '야채김밥' },
      { icon: 'onigiri', label: '주먹밥' },
      { icon: 'rice', label: '밥' },
      { icon: 'fried-rice', label: '볶음밥' },
      { icon: 'bibimbap', label: '비빔밥' },
      { icon: 'rice-bowl', label: '덮밥' },
      { icon: 'pot-rice', label: '솥밥' },
      { icon: 'yubu', label: '유부초밥' },
      { icon: 'sushi', label: '초밥' },
      { icon: 'omurice', label: '오므라이스' },
      { icon: 'curry', label: '카레' },
      { icon: 'porridge', label: '죽' },
      { icon: 'noodle', label: '국수' },
      { icon: 'ramen', label: '라면' },
      { icon: 'jajang', label: '짜장면' },
      { icon: 'pasta', label: '파스타' },
      { icon: 'tteokbokki', label: '떡볶이' },
      { icon: 'dumpling', label: '만두' },
      { icon: 'bread', label: '빵' },
      { icon: 'sandwich', label: '샌드위치' },
      { icon: 'burger', label: '햄버거' },
      { icon: 'pizza', label: '피자' },
      { icon: 'cereal', label: '시리얼' },
    ],
  },
  {
    label: '고기·생선',
    options: [
      { icon: 'beef', label: '소고기' },
      { icon: 'pork', label: '돼지고기' },
      { icon: 'bulgogi', label: '불고기' },
      { icon: 'meat-patty', label: '떡갈비' },
      { icon: 'meatball', label: '미트볼' },
      { icon: 'drumstick', label: '닭' },
      { icon: 'donkatsu', label: '돈까스' },
      { icon: 'nugget', label: '너겟' },
      { icon: 'sausage', label: '소시지' },
      { icon: 'ham', label: '햄' },
      { icon: 'fish', label: '생선' },
      { icon: 'anchovy', label: '멸치' },
      { icon: 'shrimp', label: '새우' },
      { icon: 'squid', label: '오징어' },
      { icon: 'crab', label: '게' },
      { icon: 'clam', label: '조개' },
      { icon: 'fishcake', label: '어묵' },
      { icon: 'egg', label: '삶은 계란' },
      { icon: 'fried-egg', label: '계란프라이' },
      { icon: 'egg-roll', label: '계란말이' },
      { icon: 'scramble', label: '스크램블' },
      { icon: 'quail-egg', label: '메추리알' },
      { icon: 'tofu', label: '두부' },
    ],
  },
  {
    label: '국',
    options: [
      { icon: 'soup', label: '국' },
      { icon: 'seaweed-soup', label: '미역국' },
      { icon: 'sprout-soup', label: '콩나물국' },
      { icon: 'egg-soup', label: '계란국' },
      { icon: 'radish-soup', label: '무국' },
      { icon: 'stew', label: '찌개' },
    ],
  },
  {
    label: '반찬',
    options: [
      { icon: 'greens', label: '나물' },
      { icon: 'beansprout', label: '콩나물' },
      { icon: 'broccoli', label: '브로콜리' },
      { icon: 'carrot', label: '당근' },
      { icon: 'potato', label: '감자' },
      { icon: 'sweet-potato', label: '고구마' },
      { icon: 'corn', label: '옥수수' },
      { icon: 'cucumber', label: '오이' },
      { icon: 'zucchini', label: '애호박' },
      { icon: 'pumpkin', label: '호박' },
      { icon: 'radish', label: '무' },
      { icon: 'cabbage', label: '배추' },
      { icon: 'mushroom', label: '버섯' },
      { icon: 'eggplant', label: '가지' },
      { icon: 'paprika', label: '파프리카' },
      { icon: 'onion', label: '양파' },
      { icon: 'beans', label: '콩' },
      { icon: 'laver', label: '김' },
      { icon: 'kimchi', label: '김치' },
      { icon: 'japchae', label: '잡채' },
      { icon: 'pancake', label: '전' },
      { icon: 'salad', label: '샐러드' },
    ],
  },
  {
    label: '과일',
    options: [
      { icon: 'strawberry', label: '딸기' },
      { icon: 'banana', label: '바나나' },
      { icon: 'apple', label: '사과' },
      { icon: 'pear', label: '배' },
      { icon: 'mandarin', label: '귤' },
      { icon: 'grape', label: '포도' },
      { icon: 'kiwi', label: '키위' },
      { icon: 'watermelon', label: '수박' },
      { icon: 'melon', label: '참외' },
      { icon: 'peach', label: '복숭아' },
      { icon: 'blueberry', label: '블루베리' },
      { icon: 'cherry', label: '체리' },
      { icon: 'mango', label: '망고' },
      { icon: 'pineapple', label: '파인애플' },
      { icon: 'persimmon', label: '감' },
      { icon: 'tomato', label: '토마토' },
      { icon: 'avocado', label: '아보카도' },
    ],
  },
  {
    label: '간식',
    options: [
      { icon: 'milk', label: '우유' },
      { icon: 'yogurt', label: '요거트' },
      { icon: 'cheese', label: '치즈' },
      { icon: 'juice', label: '주스' },
      { icon: 'water', label: '물' },
      { icon: 'tteok', label: '떡' },
      { icon: 'rice-puff', label: '떡뻥' },
      { icon: 'fish-bread', label: '붕어빵' },
      { icon: 'corndog', label: '핫도그' },
      { icon: 'muffin', label: '머핀' },
      { icon: 'cake', label: '케이크' },
      { icon: 'cookie', label: '쿠키' },
      { icon: 'donut', label: '도넛' },
      { icon: 'pudding', label: '푸딩' },
      { icon: 'chocolate', label: '초콜릿' },
      { icon: 'candy', label: '사탕' },
      { icon: 'icecream', label: '아이스크림' },
      { icon: 'popsicle', label: '하드' },
      { icon: 'popcorn', label: '팝콘' },
      { icon: 'nuts', label: '땅콩' },
    ],
  },
];

const ALL_OPTIONS = FOOD_ICON_CATEGORIES.flatMap((category) => category.options);
const KNOWN_ICONS = new Set(ALL_OPTIONS.map((option) => option.icon));

export function isKnownFoodIcon(icon: string) {
  return KNOWN_ICONS.has(icon);
}

/** 이름표에 들어 있거나(김밥 → 김밥 13종), 메뉴명 규칙으로 찾아지는(고등어 → 생선) 그림 */
export function searchFoodIcons(query: string): FoodIconOption[] {
  const keyword = query.replace(/\s/g, '');
  const matchedIcons = new Set(getFoodIcons(query));
  return ALL_OPTIONS.filter((option) => (
    option.label.replace(/\s/g, '').includes(keyword) || matchedIcons.has(option.icon)
  ));
}
