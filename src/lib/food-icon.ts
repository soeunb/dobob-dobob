/**
 * 메뉴 이름 → 음식 아이콘
 *
 * 1. 메뉴를 "+", ",", "/", "or", 공백 기준으로 단어로 나눈다.
 * 2. 한 단어에서는 뒤에 나오는 말이 음식의 정체다. (소고기김밥 → 김밥, 소고기무국 → 무국)
 * 3. 음식이 여러 개면 등급이 높은 것을 고른다. 한 그릇 > 메인 반찬 > 국 > 곁들임 반찬 > 과일 > 간식·음료 > 흰밥
 * 4. 등급이 같으면 먼저 적은 것을 고른다.
 */
export type FoodIcon = string;

type Rule = { icon: FoodIcon; tier: number; words: string[]; exact?: string[] };

const TIER = { dish: 1, main: 2, soup: 3, side: 4, fruit: 5, snack: 6, rice: 7 } as const;

/** words: 단어 안에 들어 있으면 일치, exact: 단어가 정확히 같을 때만 일치 */
const RULES: Rule[] = [
  // 한 그릇
  { icon: 'gimbap', tier: TIER.dish, words: ['김밥'] },
  { icon: 'onigiri', tier: TIER.dish, words: ['주먹밥', '삼각김밥'] },
  { icon: 'fried-rice', tier: TIER.dish, words: ['볶음밥'] },
  { icon: 'bibimbap', tier: TIER.dish, words: ['비빔밥'] },
  { icon: 'rice-bowl', tier: TIER.dish, words: ['덮밥'] },
  { icon: 'pot-rice', tier: TIER.dish, words: ['솥밥', '영양밥'] },
  { icon: 'yubu', tier: TIER.dish, words: ['유부초밥'] },
  { icon: 'sushi', tier: TIER.dish, words: ['초밥'] },
  { icon: 'omurice', tier: TIER.dish, words: ['오므라이스'] },
  { icon: 'curry', tier: TIER.dish, words: ['카레', '하이라이스'] },
  { icon: 'jajang', tier: TIER.dish, words: ['짜장'] },
  { icon: 'pasta', tier: TIER.dish, words: ['파스타', '스파게티'] },
  { icon: 'ramen', tier: TIER.dish, words: ['라면', '라멘', '짬뽕'] },
  { icon: 'noodle', tier: TIER.dish, words: ['국수', '우동', '칼국수', '냉면', '소면', '쌀국수'] },
  { icon: 'porridge', tier: TIER.dish, words: ['죽', '스프', '수프'] },
  { icon: 'dumpling', tier: TIER.dish, words: ['만두'] },
  { icon: 'tteokbokki', tier: TIER.dish, words: ['떡볶이'] },
  { icon: 'pizza', tier: TIER.dish, words: ['피자'] },
  { icon: 'burger', tier: TIER.dish, words: ['버거'] },
  { icon: 'sandwich', tier: TIER.dish, words: ['샌드위치', '토스트'] },
  { icon: 'cereal', tier: TIER.dish, words: ['시리얼', '오트밀'] },
  { icon: 'bread', tier: TIER.dish, words: ['식빵', '모닝빵', '베이글', '빵'] },
  // 메인 반찬
  { icon: 'fish', tier: TIER.main, words: ['생선', '고등어', '갈치', '연어', '조기', '굴비', '가자미', '삼치', '임연수'] },
  { icon: 'beef', tier: TIER.main, words: ['소고기', '쇠고기', '한우', '스테이크', '고기'] },
  { icon: 'pork', tier: TIER.main, words: ['돼지고기', '삼겹살', '목살', '수육', '보쌈', '동파육', '베이컨'] },
  { icon: 'bulgogi', tier: TIER.main, words: ['불고기', '제육', '갈비', '장조림'] },
  { icon: 'meat-patty', tier: TIER.main, words: ['떡갈비', '함박', '동그랑땡'] },
  { icon: 'meatball', tier: TIER.main, words: ['미트볼', '완자'] },
  { icon: 'drumstick', tier: TIER.main, words: ['닭봉', '닭다리', '치킨', '닭고기', '닭'] },
  { icon: 'donkatsu', tier: TIER.main, words: ['돈까스', '돈가스', '생선까스'] },
  { icon: 'nugget', tier: TIER.main, words: ['너겟', '탕수육', '강정'] },
  { icon: 'sausage', tier: TIER.main, words: ['소세지', '소시지', '비엔나'] },
  { icon: 'ham', tier: TIER.main, words: ['스팸'], exact: ['햄'] },
  { icon: 'egg-roll', tier: TIER.main, words: ['계란말이', '달걀말이'] },
  { icon: 'scramble', tier: TIER.main, words: ['스크램블', '토마토계란', '계란찜', '달걀찜'] },
  { icon: 'fried-egg', tier: TIER.main, words: ['계란후라이', '계란프라이', '후라이'] },
  { icon: 'quail-egg', tier: TIER.main, words: ['메추리알'] },
  { icon: 'egg', tier: TIER.main, words: ['계란', '달걀'] },
  { icon: 'tofu', tier: TIER.main, words: ['두부'] },
  { icon: 'shrimp', tier: TIER.main, words: ['새우'] },
  { icon: 'squid', tier: TIER.main, words: ['오징어', '문어', '쭈꾸미', '낙지'] },
  { icon: 'crab', tier: TIER.main, words: ['꽃게', '게살', '맛살'] },
  { icon: 'clam', tier: TIER.main, words: ['조개', '바지락', '전복', '홍합'], exact: ['굴'] },
  { icon: 'japchae', tier: TIER.main, words: ['잡채'] },
  { icon: 'pancake', tier: TIER.main, words: ['부침개', '감자전', '김치전', '파전', '애호박전', '호박전', '동태전', '육전', '야채전', '채소전'], exact: ['전'] },
  // 국
  { icon: 'seaweed-soup', tier: TIER.soup, words: ['미역국'] },
  { icon: 'sprout-soup', tier: TIER.soup, words: ['콩나물국'] },
  { icon: 'egg-soup', tier: TIER.soup, words: ['계란국', '달걀국'] },
  { icon: 'radish-soup', tier: TIER.soup, words: ['무국', '뭇국'] },
  { icon: 'stew', tier: TIER.soup, words: ['찌개', '전골', '순두부'] },
  { icon: 'soup', tier: TIER.soup, words: ['국물', '국밥', '황태국', '북엇국', '된장국', '시금치국', '배추국', '떡국', '곰탕', '설렁탕', '갈비탕', '삼계탕'], exact: ['국', '탕'] },
  // 곁들임 반찬
  { icon: 'anchovy', tier: TIER.side, words: ['멸치'] },
  { icon: 'fishcake', tier: TIER.side, words: ['어묵', '오뎅'] },
  { icon: 'kimchi', tier: TIER.side, words: ['김치', '깍두기'] },
  { icon: 'salad', tier: TIER.side, words: ['샐러드'] },
  { icon: 'broccoli', tier: TIER.side, words: ['브로콜리'] },
  { icon: 'carrot', tier: TIER.side, words: ['당근'] },
  { icon: 'sweet-potato', tier: TIER.side, words: ['고구마'] },
  { icon: 'potato', tier: TIER.side, words: ['감자'] },
  { icon: 'corn', tier: TIER.side, words: ['옥수수'] },
  { icon: 'cucumber', tier: TIER.side, words: ['오이'] },
  { icon: 'zucchini', tier: TIER.side, words: ['애호박'] },
  { icon: 'pumpkin', tier: TIER.side, words: ['단호박', '호박'] },
  { icon: 'radish', tier: TIER.side, words: ['무나물', '무조림', '무생채'], exact: ['무'] },
  { icon: 'beansprout', tier: TIER.side, words: ['콩나물', '숙주'] },
  { icon: 'greens', tier: TIER.side, words: ['시금치', '나물', '무침'] },
  { icon: 'cabbage', tier: TIER.side, words: ['양배추', '배추', '상추'] },
  { icon: 'mushroom', tier: TIER.side, words: ['버섯'] },
  { icon: 'eggplant', tier: TIER.side, words: ['가지'] },
  { icon: 'paprika', tier: TIER.side, words: ['파프리카', '피망'] },
  { icon: 'onion', tier: TIER.side, words: ['양파'] },
  { icon: 'beans', tier: TIER.side, words: ['완두콩', '콩자반'], exact: ['콩'] },
  { icon: 'laver', tier: TIER.side, words: ['김가루', '조미김', '김자반'], exact: ['김'] },
  // 과일
  { icon: 'tomato', tier: TIER.fruit, words: ['토마토'] },
  { icon: 'strawberry', tier: TIER.fruit, words: ['딸기'] },
  { icon: 'banana', tier: TIER.fruit, words: ['바나나'] },
  { icon: 'apple', tier: TIER.fruit, words: ['사과'] },
  { icon: 'pear', tier: TIER.fruit, words: [], exact: ['배'] },
  { icon: 'mandarin', tier: TIER.fruit, words: ['오렌지', '한라봉', '감귤'], exact: ['귤'] },
  { icon: 'grape', tier: TIER.fruit, words: ['포도', '샤인머스캣', '샤인머스켓'] },
  { icon: 'kiwi', tier: TIER.fruit, words: ['키위'] },
  { icon: 'watermelon', tier: TIER.fruit, words: ['수박'] },
  { icon: 'melon', tier: TIER.fruit, words: ['참외', '멜론'] },
  { icon: 'peach', tier: TIER.fruit, words: ['복숭아', '자두'] },
  { icon: 'blueberry', tier: TIER.fruit, words: ['블루베리'] },
  { icon: 'cherry', tier: TIER.fruit, words: ['체리'] },
  { icon: 'mango', tier: TIER.fruit, words: ['망고'] },
  { icon: 'pineapple', tier: TIER.fruit, words: ['파인애플'] },
  { icon: 'persimmon', tier: TIER.fruit, words: ['단감', '홍시', '곶감'], exact: ['감'] },
  { icon: 'avocado', tier: TIER.fruit, words: ['아보카도'] },
  // 간식·음료
  { icon: 'yogurt', tier: TIER.snack, words: ['요거트', '요구르트', '요플레'] },
  { icon: 'cheese', tier: TIER.snack, words: ['치즈'] },
  { icon: 'fish-bread', tier: TIER.snack, words: ['붕어빵'] },
  { icon: 'rice-puff', tier: TIER.snack, words: ['떡뻥', '쌀과자'] },
  { icon: 'tteok', tier: TIER.snack, words: ['가래떡', '송편', '인절미', '백설기'], exact: ['떡'] },
  { icon: 'corndog', tier: TIER.snack, words: ['핫도그'] },
  { icon: 'muffin', tier: TIER.snack, words: ['머핀', '카스테라'] },
  { icon: 'cake', tier: TIER.snack, words: ['케이크', '케익'] },
  { icon: 'cookie', tier: TIER.snack, words: ['쿠키', '과자', '비스킷'] },
  { icon: 'donut', tier: TIER.snack, words: ['도넛', '도너츠'] },
  { icon: 'pudding', tier: TIER.snack, words: ['푸딩'] },
  { icon: 'chocolate', tier: TIER.snack, words: ['초콜릿', '초코'] },
  { icon: 'candy', tier: TIER.snack, words: ['사탕', '젤리', '콜리츄스'] },
  { icon: 'popsicle', tier: TIER.snack, words: ['하드', '쭈쭈바'] },
  { icon: 'icecream', tier: TIER.snack, words: ['아이스크림'] },
  { icon: 'popcorn', tier: TIER.snack, words: ['팝콘'] },
  { icon: 'nuts', tier: TIER.snack, words: ['땅콩', '견과', '호두', '아몬드'] },
  { icon: 'juice', tier: TIER.snack, words: ['주스', '쥬스', '스무디'] },
  { icon: 'milk', tier: TIER.snack, words: ['우유', '두유'] },
  { icon: 'water', tier: TIER.snack, words: ['보리차'], exact: ['물'] },
  // 흰밥은 다른 게 하나도 없을 때만
  { icon: 'rice', tier: TIER.rice, words: ['밥'] },
];

/** 김밥은 앞에 붙은 재료를 토핑으로 올린다. (소고기김밥, 치즈김밥) 위에 있을수록 먼저 */
const GIMBAP_TOPPINGS: [icon: FoodIcon, words: string[]][] = [
  ['gimbap-donkatsu', ['돈까스', '돈가스']],
  ['gimbap-shrimp', ['새우']],
  ['gimbap-beef', ['소고기', '쇠고기', '불고기', '한우', '고기']],
  ['gimbap-tuna', ['참치']],
  ['gimbap-anchovy', ['멸치']],
  ['gimbap-ham', ['스팸', '햄']],
  ['gimbap-kimchi', ['김치']],
  ['gimbap-egg', ['계란', '달걀']],
  ['gimbap-carrot', ['당근']],
  ['gimbap-cheese', ['치즈']],
  ['gimbap-veggie', ['야채', '채소', '시금치', '깻잎', '오이']],
];

function gimbapIcon(word: string): FoodIcon {
  const hit = GIMBAP_TOPPINGS.filter(([, words]) => words.some((w) => word.includes(w))).map(([icon]) => icon);
  if (hit.includes('gimbap-beef') && hit.includes('gimbap-cheese')) return 'gimbap-beef-cheese';
  return hit[0] ?? 'gimbap';
}

type Match = { icon: FoodIcon; tier: number };

const splitMenu = (name: string) =>
  name
    .replace(/\([^)]*\)/g, ' ')
    .split(/[+,/&·\s]+|or/i)
    .map((w) => w.replace(/[\d!?.~*]+(개|알|장|조각|g)?/g, '').trim())
    .filter(Boolean);

function matchWord(word: string): Match | null {
  let best: (Match & { end: number; len: number }) | null = null;
  for (const rule of RULES) {
    for (const key of rule.words) {
      const at = word.lastIndexOf(key);
      if (at < 0) continue;
      const end = at + key.length;
      // 더 뒤에서 끝나는 말이 이기고, 끝이 같으면 더 긴 말이 이긴다
      if (!best || end > best.end || (end === best.end && key.length > best.len)) {
        best = { icon: rule.icon, tier: rule.tier, end, len: key.length };
      }
    }
    if (rule.exact?.includes(word)) return { icon: rule.icon, tier: rule.tier };
  }
  if (best?.icon === 'gimbap') return { icon: gimbapIcon(word), tier: best.tier };
  return best && { icon: best.icon, tier: best.tier };
}

/** 메뉴에 들어 있는 음식 아이콘 전부 (중요한 순서) */
export function getFoodIcons(name: string): FoodIcon[] {
  const found = splitMenu(name)
    .map(matchWord)
    .filter((m): m is Match => m !== null);
  found.sort((a, b) => a.tier - b.tier); // 안정 정렬이라 등급이 같으면 적은 순서 유지
  return [...new Set(found.map((m) => m.icon))];
}

/** 대표 아이콘 하나. 못 찾으면 식사는 밥그릇, 간식은 쿠키 */
export function getFoodIcon(name: string, kind: 'meal' | 'snack' = 'meal'): FoodIcon {
  return getFoodIcons(name)[0] ?? (kind === 'snack' ? 'cookie' : 'rice');
}
