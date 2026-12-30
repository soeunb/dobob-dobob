import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent } from 'react';
import {
  addDaysToDateKey,
  addMonthsToDateKey,
  formatKoreanDate,
  formatKoreanMonth,
  getMonthCalendarDates,
  getWeekDateKeys,
  todayKey,
} from './lib/date';
import {
  createHousehold,
  cancelMemoReminder,
  deleteMeal,
  deleteMemo,
  deleteMemos,
  deleteMenuIcon,
  deleteMyAccount,
  deleteTemplates,
  fetchMeals,
  fetchMemos,
  fetchMyHouseholds,
  fetchMemoReminders,
  fetchMenuIcons,
  fetchProfiles,
  fetchPushReadyUserIds,
  fetchRecipes,
  fetchTemplates,
  getCurrentProfile,
  getSession,
  joinHousehold,
  LastMemberError,
  leaveHousehold,
  ensureProfile,
  saveMenuIcon,
  saveTemplate,
  scheduleMemoReminder,
  signIn,
  signOut,
  signOutLocally,
  signUp,
  slotLabel,
  upsertMeal,
  upsertMemo,
  updateHouseholdName,
  updateProfileDisplayName,
  updateProfileRecipeBookStatus,
} from './lib/store';
import { FoodIcon, UiIcon } from './components/CrayonIcon';
import type { UiIconName } from './components/CrayonIcon';
import { IconPicker } from './components/IconPicker';
import { crayonUiReady, preloadFoodIcons } from './lib/crayon-images';
import { getFoodIcon } from './lib/food-icon';
import { MenuIconContext, pickedIcon, resolveMainMenuIcon, resolveMenuIcon, useMenuIcon } from './lib/menu-icon';
import type { MenuIconMap } from './lib/menu-icon';
import { favoriteMenuNames, favoriteNote, groupFavorites, isSameMenuSet } from './lib/favorites';
import { useBackStep } from './lib/back-steps';
import { addMenuComments, getMenuDisplay, joinMenuNames, splitMenuNames, toMenuRowsInput } from './lib/menu-rows';
import {
  getPushStatus,
  needsHomeScreenForPush,
  notifyHouseholdPush,
  registerPushSubscription,
  removePushSubscription,
  sendTestPush,
  syncPushSubscription,
} from './lib/push';
import { logToHq } from './lib/log-to-hq';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  FridgeMemo,
  Household,
  MealInput,
  MealMission,
  MealMissionItemInput,
  MealSlot,
  MemoReminder,
  MenuTemplate,
  PrepTag,
  Profile,
  Recipe,
  StorageTag,
} from './types';

const defaultItem: MealMissionItemInput = {
  name: '',
  location: '',
  storage_tags: [],
  prep: '',
  prep_tags: [],
  amount: '',
};

const defaultInput: MealInput = {
  meal_date: todayKey(),
  slot: 'breakfast',
  menu_name: '',
  note: '',
  items: [],
};

const MEMO_PAGE_SIZE = 6;
function hasItemContent(item: MealMissionItemInput) {
  return Boolean(
    item.name.trim() ||
    item.location.trim() ||
    item.prep.trim() ||
    item.amount.trim() ||
    item.storage_tags.length > 0 ||
    item.prep_tags.length > 0,
  );
}

function mealToInput(meal: MealMission, overrides: Partial<Pick<MealInput, 'meal_date' | 'slot'>> = {}): MealInput {
  return {
    meal_date: overrides.meal_date || meal.meal_date,
    slot: overrides.slot || meal.slot,
    menu_name: meal.menu_name,
    note: meal.note,
    items: meal.items.length > 0
      ? meal.items.map((item) => ({
          name: item.name,
          location: item.location,
          storage_tags: item.storage_tags,
          prep: item.prep,
          prep_tags: item.prep_tags,
          amount: item.amount,
        }))
      : [],
  };
}

function templateToInput(
  template: MenuTemplate,
  overrides: Partial<Pick<MealInput, 'meal_date' | 'slot'>> = {},
): MealInput {
  return {
    meal_date: overrides.meal_date || todayKey(),
    slot: overrides.slot || 'breakfast',
    menu_name: template.menu_name,
    note: template.note,
    items: template.items.length > 0
      ? template.items.map((item) => ({
          name: item.name,
          location: item.location,
          storage_tags: item.storage_tags,
          prep: item.prep,
          prep_tags: item.prep_tags,
          amount: item.amount,
        }))
      : template.storage_tags && template.storage_tags.length > 0
        ? [{ ...defaultItem, name: template.menu_name, storage_tags: template.storage_tags }]
        : [],
  };
}

function normalizeInputItem(item: MealMissionItemInput): MealMissionItemInput {
  return {
    name: item.name.trim(),
    location: item.location.trim(),
    storage_tags: Array.from(new Set(item.storage_tags)),
    prep: item.prep.trim(),
    prep_tags: Array.from(new Set(item.prep_tags)),
    amount: item.amount.trim(),
  };
}

function compactMealInput(input: MealInput, menuName: string): MealInput {
  if (input.slot === 'snack') {
    const storage_tags = input.items[0]?.storage_tags || [];
    return {
      meal_date: input.meal_date || todayKey(),
      slot: input.slot,
      menu_name: menuName,
      note: input.note.trim(),
      items: [{
        ...defaultItem,
        name: menuName,
        storage_tags,
      }],
    };
  }

  const items = input.items.map(normalizeInputItem).filter(hasItemContent);

  return {
    meal_date: input.meal_date || todayKey(),
    slot: input.slot,
    menu_name: menuName,
    note: input.note.trim(),
    items,
  };
}

function filterTemplatesByName(templates: MenuTemplate[], query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return templates;
  return templates.filter((template) => (
    [...favoriteMenuNames(template), template.menu_name, template.note]
      .some((text) => text.toLowerCase().includes(normalizedQuery))
  ));
}

const storageOptions: Array<{ value: StorageTag; label: string }> = [
  { value: 'fridge', label: '냉장' },
  { value: 'freezer', label: '냉동' },
  { value: 'room', label: '실온' },
];
/** 손이 살짝 흔들린 정도로는 하단 메뉴 크기가 바뀌지 않게 하는 거리(px) */
const NAV_TOGGLE_DISTANCE = 8;
/** 맨 위 근처에서는 항상 큰 메뉴를 보여준다. */
const NAV_EXPAND_TOP = 24;
type AppTab = 'home' | 'write' | 'history' | 'templates' | 'family' | 'settings';

const menuPlaceholders = ['예: 닭봉', '예: 미역국', '예: 시금치나물'];
const compositionStorageOptions = storageOptions.filter((option) => option.value !== 'room');
const mealSlots: MealSlot[] = ['breakfast', 'lunch', 'dinner'];
const mealSlotOrder: Record<MealSlot, number> = {
  breakfast: 0,
  lunch: 1,
  dinner: 2,
  snack: 3,
};

function inviteCodeFromPath() {
  const match = window.location.pathname.match(/^\/join\/([A-Za-z0-9_-]+)/);
  return match?.[1]?.toUpperCase() || '';
}

function inviteLink(code: string) {
  return `${window.location.origin}/join/${code}`;
}

function App() {
  const [isAuthed, setIsAuthed] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isUiReady, setIsUiReady] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [meals, setMeals] = useState<MealMission[]>([]);
  const [menuIcons, setMenuIcons] = useState<MenuIconMap>({});
  const [canPickMenuIcon, setCanPickMenuIcon] = useState(false);
  const [monthMeals, setMonthMeals] = useState<MealMission[]>([]);
  const [templates, setTemplates] = useState<MenuTemplate[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [memos, setMemos] = useState<FridgeMemo[]>([]);
  const [memoReminders, setMemoReminders] = useState<MemoReminder[]>([]);
  const [hasMoreMemos, setHasMoreMemos] = useState(false);
  const [isMemoLoading, setIsMemoLoading] = useState(false);
  const [isMemoSelectMode, setIsMemoSelectMode] = useState(false);
  const [selectedMemoIds, setSelectedMemoIds] = useState<string[]>([]);
  const [isTemplateSelectMode, setIsTemplateSelectMode] = useState(false);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [favoriteSearchQuery, setFavoriteSearchQuery] = useState('');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null);
  const [currentHousehold, setCurrentHousehold] = useState<Household | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  /** 등록 화면에 들어오기 전 탭과 스크롤 위치. 뒤로 가면 보던 자리로 돌아간다. */
  const [writeOrigin, setWriteOrigin] = useState<{ tab: Exclude<AppTab, 'write'>; scrollY: number }>({ tab: 'home', scrollY: 0 });
  const openedInputRef = useRef('');
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [calendarView, setCalendarView] = useState<'day' | 'week' | 'month'>('day');
  /** 주간이나 월간에서 날짜를 눌러 들어왔으면, 뒤로 갈 때 돌아갈 보기 */
  const [returnView, setReturnView] = useState<'week' | 'month' | null>(null);
  const [editing, setEditing] = useState<MealMission | null>(null);
  const [input, setInput] = useState<MealInput>(defaultInput);
  const [memoBody, setMemoBody] = useState('');
  const [pushReadyUserIds, setPushReadyUserIds] = useState<string[] | null>(null);
  const [pushStatus, setPushStatus] = useState(() => getPushStatus());
  const [householdName, setHouseholdName] = useState('');
  const [householdNameDraft, setHouseholdNameDraft] = useState('');
  const [isEditingHouseholdName, setIsEditingHouseholdName] = useState(false);
  const [isSavingHouseholdName, setIsSavingHouseholdName] = useState(false);
  const [settingsDisplayName, setSettingsDisplayName] = useState('');
  const [archiveTab, setArchiveTab] = useState<'favorites' | 'recipes'>('favorites');
  const [isSavingRecipeBookStatus, setIsSavingRecipeBookStatus] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [pendingInviteCode, setPendingInviteCode] = useState(() => inviteCodeFromPath());
  const [isJoiningInvite, setIsJoiningInvite] = useState(false);
  const [message, setMessage] = useState('');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [leaveRequest, setLeaveRequest] = useState<LeaveRequest | null>(null);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [hqTestStatus, setHqTestStatus] = useState('');
  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const bottomNavRef = useRef<HTMLElement>(null);
  const householdId = currentHousehold?.id || '';
  const recipeBookStatus = currentProfile?.recipe_book_status || 'never_enabled';
  const isRecipeBookEnabled = recipeBookStatus === 'enabled';
  const canEditHouseholdName = Boolean(
    currentHousehold?.created_by &&
    currentProfile?.id &&
    currentHousehold.created_by === currentProfile.id,
  );

  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => {
      setMessage('');
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    setSettingsDisplayName(currentProfile?.display_name || '');
  }, [currentProfile?.display_name]);

  useEffect(() => {
    setHouseholdNameDraft(currentHousehold?.name || '');
    setIsEditingHouseholdName(false);
  }, [currentHousehold?.id, currentHousehold?.name]);

  // 내리면 하단 메뉴가 작아지고, 올리면 다시 커진다. 스크롤 중에 화면을 다시 그리지 않게 클래스만 바꾼다.
  useEffect(() => {
    let lastY = window.scrollY;
    let travel = 0;

    function handleScroll() {
      // 아이폰은 끝에서 튕길 때 범위를 벗어난 값이 오므로, 그 움직임은 무시한다.
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      const currentY = Math.max(0, Math.min(window.scrollY, maxY));
      const delta = currentY - lastY;
      lastY = currentY;

      if (currentY <= NAV_EXPAND_TOP) {
        travel = 0;
        bottomNavRef.current?.classList.remove('is-compact');
        return;
      }
      if (delta === 0) return;

      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (Math.abs(travel) >= NAV_TOGGLE_DISTANCE) {
        bottomNavRef.current?.classList.toggle('is-compact', travel > 0);
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  async function refresh(memoLimitOverride?: number) {
    if (!householdId) return;
    const memoLimit = Math.max(memoLimitOverride ?? memos.length, MEMO_PAGE_SIZE);
    const [mealResult, templateResult, recipeResult, memoResult, profileResult, reminderResult, menuIconResult] = await Promise.allSettled([
      fetchMeals(householdId),
      fetchTemplates(householdId),
      fetchRecipes(householdId),
      fetchMemos(householdId, 0, memoLimit),
      fetchProfiles(householdId),
      fetchMemoReminders(householdId),
      fetchMenuIcons(householdId),
    ]);

    if (mealResult.status === 'fulfilled') {
      setMeals(mealResult.value);
    } else {
      console.error('[dobob refresh] meals failed', mealResult.reason);
    }

    if (templateResult.status === 'fulfilled') {
      setTemplates(templateResult.value);
    } else {
      console.error('[dobob refresh] templates failed', templateResult.reason);
    }

    if (recipeResult.status === 'fulfilled') {
      setRecipes(recipeResult.value);
    } else {
      console.error('[dobob refresh] recipes failed', recipeResult.reason);
    }

    if (memoResult.status === 'fulfilled') {
      setMemos(memoResult.value.memos);
      setHasMoreMemos(memoResult.value.hasMore);
    } else {
      console.error('[dobob refresh] memos failed', memoResult.reason);
    }

    if (profileResult.status === 'fulfilled') {
      setProfiles(profileResult.value);
    } else {
      console.error('[dobob refresh] profiles failed', profileResult.reason);
    }

    if (reminderResult.status === 'fulfilled') {
      setMemoReminders(reminderResult.value);
    } else {
      console.error('[dobob refresh] memo reminders failed', reminderResult.reason);
    }

    if (menuIconResult.status === 'fulfilled') {
      setMenuIcons(menuIconResult.value || {});
      setCanPickMenuIcon(menuIconResult.value !== null);
    } else {
      console.error('[dobob refresh] menu icons failed', menuIconResult.reason);
    }
  }

  useEffect(() => {
    let isMounted = true;

    function clearSessionState() {
      setCurrentProfile(null);
      setCurrentHousehold(null);
      setIsAuthed(false);
      setMeals([]);
      setMonthMeals([]);
      setMenuIcons({});
      setCanPickMenuIcon(false);
      setMemos([]);
      setMemoReminders([]);
      setHasMoreMemos(false);
      setIsMemoSelectMode(false);
      setSelectedMemoIds([]);
      setTemplates([]);
      setRecipes([]);
      setProfiles([]);
    }

    async function restoreProfileAndHousehold() {
      const profile = await getCurrentProfile();
      if (!isMounted) return;

      if (!profile?.display_name) {
        clearSessionState();
        setMessage('프로필 정보가 없어요. 다시 로그인해주세요.');
        return;
      }

      const households = await fetchMyHouseholds();
      if (!isMounted) return;

      setCurrentProfile(profile);
      setCurrentHousehold(households[0] || null);
      setIsAuthed(true);
    }

    async function restoreSession() {
      try {
        const session = await getSession();
        if (!isMounted) return;

        if (session) {
          await restoreProfileAndHousehold();
        } else {
          clearSessionState();
        }
      } catch (error) {
        console.error(error);
        if (!isMounted) return;
        setMessage(error instanceof Error ? error.message : 'Supabase 연결을 확인해주세요.');
        clearSessionState();
      } finally {
        if (isMounted) setIsAuthLoading(false);
      }
    }

    restoreSession();

    const authSubscription = isSupabaseConfigured
      ? supabase!.auth.onAuthStateChange((_event, session) => {
          if (!isMounted) return;

          if (!session) {
            clearSessionState();
            setIsAuthLoading(false);
            return;
          }

          setTimeout(async () => {
            try {
              await restoreProfileAndHousehold();
            } catch (error) {
              console.error(error);
              if (!isMounted) return;
              setMessage(error instanceof Error ? error.message : '프로필 정보를 불러오지 못했어요.');
              clearSessionState();
            } finally {
              if (isMounted) setIsAuthLoading(false);
            }
          }, 0);
        }).data.subscription
      : null;

    return () => {
      isMounted = false;
      authSubscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    crayonUiReady.then(() => setIsUiReady(true));
  }, []);

  // 로그인할 때 키보드 때문에 밀려 올라간 화면을 맨 위로 되돌린다.
  useEffect(() => {
    if (!isAuthed) return undefined;
    window.scrollTo(0, 0);
    const timer = window.setTimeout(() => window.scrollTo(0, 0), 350);
    return () => window.clearTimeout(timer);
  }, [isAuthed]);

  useEffect(() => {
    if (!isAuthed || !currentProfile || !currentHousehold) return;
    setMemos([]);
    setMemoReminders([]);
    setHasMoreMemos(false);
    refresh(MEMO_PAGE_SIZE);
  }, [isAuthed, currentProfile?.id, currentHousehold?.id]);

  useEffect(() => {
    if (!isAuthed || !currentProfile || !pendingInviteCode || isJoiningInvite) return;

    if (currentHousehold) {
      if (currentHousehold.invite_code === pendingInviteCode) {
        setPendingInviteCode('');
        window.history.replaceState({}, '', '/');
        return;
      }

      setMessage('이미 다른 집에 참여 중이에요. 지금은 한 계정으로 한 집만 쓸 수 있어요.');
      return;
    }

    async function joinFromInviteLink() {
      try {
        setIsJoiningInvite(true);
        const household = await joinHousehold(pendingInviteCode);
        setCurrentHousehold({ ...household, role: 'member' });
        setPendingInviteCode('');
        setMessage('');
        window.history.replaceState({}, '', '/');
      } catch (error) {
        console.error(error);
        setMessage(error instanceof Error ? error.message : '초대 링크를 확인해주세요.');
      } finally {
        setIsJoiningInvite(false);
      }
    }

    joinFromInviteLink();
  }, [isAuthed, currentProfile?.id, currentHousehold?.id, pendingInviteCode, isJoiningInvite]);

  useEffect(() => {
    if (!isAuthed || !currentHousehold || !supabase) return;
    const client = supabase;

    const channel = client
      .channel(`household-${currentHousehold.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'fridge_memos',
          filter: `household_id=eq.${currentHousehold.id}`,
        },
        () => refresh(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'meal_missions',
          filter: `household_id=eq.${currentHousehold.id}`,
        },
        () => refresh(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'meal_mission_items',
        },
        () => refresh(),
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'households',
          filter: `id=eq.${currentHousehold.id}`,
        },
        (payload) => {
          const updatedHousehold = payload.new as Household;
          setCurrentHousehold((current) => {
            if (!current || current.id !== updatedHousehold.id) return current;
            return {
              ...current,
              ...updatedHousehold,
              role: current.role,
            };
          });
        },
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [isAuthed, currentHousehold?.id]);

  function authorName(authorId?: string | null) {
    if (!authorId) return '';
    return profiles.find((profile) => profile.id === authorId)?.display_name || '';
  }

  const baseTab = activeTab === 'write' ? writeOrigin.tab : activeTab;
  useBackStep(baseTab === 'home' && calendarView === 'day' && returnView !== null, () => {
    if (returnView) selectCalendarView(returnView);
  });
  useBackStep(baseTab !== 'home', () => switchTab('home'));
  useBackStep(activeTab === 'write', () => {
    if (JSON.stringify(input) !== openedInputRef.current && !confirm('적던 내용은 저장되지 않아요. 나갈까요?')) return false;
    setEditing(null);
    setInput({ ...defaultInput });
    switchTab(writeOrigin.tab, writeOrigin.scrollY);
    return true;
  });
  useBackStep(isTemplateSelectMode, cancelTemplateSelectMode);
  useBackStep(isMemoSelectMode, cancelMemoSelection);

  // 등록 화면을 열었을 때의 내용을 기억해서, 적은 게 있을 때만 나갈지 물어본다.
  useEffect(() => {
    if (activeTab === 'write') openedInputRef.current = JSON.stringify(input);
  }, [activeTab]);

  function selectCalendarView(view: 'day' | 'week' | 'month') {
    setCalendarView(view);
    setReturnView(null);
  }

  function switchTab(tab: AppTab, scrollTop = 0) {
    if (tab === 'write' && activeTab !== 'write') {
      setWriteOrigin({ tab: activeTab, scrollY: window.scrollY });
    }
    setActiveTab(tab);
    bottomNavRef.current?.classList.remove('is-compact');
    if (tab === 'templates') {
      setArchiveTab('favorites');
    } else {
      setIsTemplateSelectMode(false);
      setSelectedTemplateIds([]);
    }
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: scrollTop, behavior: scrollTop > 0 ? 'auto' : 'smooth' });
    });
  }

  function moveSelectedDate(amount: number) {
    setSelectedDate((currentDate) => addDaysToDateKey(currentDate || todayKey(), amount));
  }

  const monthCalendarDates = useMemo(() => getMonthCalendarDates(selectedDate), [selectedDate]);
  const monthStartKey = monthCalendarDates[0].dateKey;
  const monthEndKey = monthCalendarDates[monthCalendarDates.length - 1].dateKey;

  // meals에는 최근 기록만 들어 있어서, 보고 있는 달의 식사는 따로 불러온다.
  useEffect(() => {
    if (!isAuthed || !householdId) return undefined;
    let isCurrent = true;
    fetchMeals(householdId, { from: monthStartKey, to: monthEndKey, limit: 300 })
      .then((nextMeals) => {
        if (isCurrent) setMonthMeals(nextMeals);
      })
      .catch((error) => console.error('[dobob meal] month fetch failed', error));
    return () => {
      isCurrent = false;
    };
  }, [isAuthed, householdId, monthStartKey, monthEndKey, meals]);

  const calendarMeals = useMemo(() => {
    const mealsById = new Map(monthMeals.map((meal) => [meal.id, meal]));
    meals.forEach((meal) => mealsById.set(meal.id, meal));
    return Array.from(mealsById.values());
  }, [meals, monthMeals]);

  useEffect(() => {
    const menuNames = [...calendarMeals, ...templates].flatMap((menu) => (
      'slot' in menu && menu.slot === 'snack' ? [] : splitMenuNames(menu.menu_name)
    ));
    const snackNames = calendarMeals.filter((meal) => meal.slot === 'snack').map((meal) => meal.menu_name);
    preloadFoodIcons([
      ...menuNames.map((name) => resolveMenuIcon(menuIcons, name)),
      ...snackNames.map((name) => resolveMenuIcon(menuIcons, name, 'snack')),
    ]);
  }, [calendarMeals, templates, menuIcons]);

  const todayMeals = useMemo(() => {
    return calendarMeals
      .filter((meal) => meal.meal_date === selectedDate && meal.slot !== 'snack')
      .sort((a, b) => mealSlotOrder[a.slot] - mealSlotOrder[b.slot]);
  }, [calendarMeals, selectedDate]);

  const todaySnacks = useMemo(
    () => calendarMeals.filter((meal) => meal.meal_date === selectedDate && meal.slot === 'snack'),
    [calendarMeals, selectedDate],
  );

  const todayDateKey = todayKey();
  // 하루에 여러 메뉴가 있으면 대표 그림 하나만 보여준다. 식사가 없는 날은 간식 그림을 쓴다.
  const foodIconByDate = useMemo(() => {
    const mealsByDate = new Map<string, MealMission[]>();
    calendarMeals.forEach((meal) => {
      mealsByDate.set(meal.meal_date, [...(mealsByDate.get(meal.meal_date) || []), meal]);
    });

    return new Map(Array.from(mealsByDate, ([dateKey, dateMeals]) => {
      const mainMeals = dateMeals.filter((meal) => meal.slot !== 'snack');
      const kind = mainMeals.length > 0 ? 'meal' : 'snack';
      const names = (mainMeals.length > 0 ? mainMeals : dateMeals)
        .sort((a, b) => mealSlotOrder[a.slot] - mealSlotOrder[b.slot])
        .map((meal) => meal.menu_name);
      const menuNames = kind === 'meal' ? names.flatMap(splitMenuNames) : names;
      return [dateKey, resolveMainMenuIcon(menuIcons, menuNames, kind)] as const;
    }));
  }, [calendarMeals, menuIcons]);
  const weekDateKeys = useMemo(() => getWeekDateKeys(selectedDate), [selectedDate]);
  const weekMealsByDate = useMemo(() => {
    const weekDateSet = new Set(weekDateKeys);
    const mealsByDate = new Map<string, MealMission[]>();

    calendarMeals
      .filter((meal) => meal.slot !== 'snack' && weekDateSet.has(meal.meal_date))
      .sort((a, b) => mealSlotOrder[a.slot] - mealSlotOrder[b.slot])
      .forEach((meal) => {
        const dateMeals = mealsByDate.get(meal.meal_date) || [];
        dateMeals.push(meal);
        mealsByDate.set(meal.meal_date, dateMeals);
      });

    return mealsByDate;
  }, [calendarMeals, weekDateKeys]);

  function selectCalendarDate(dateKey: string) {
    setSelectedDate(dateKey);
    setReturnView(calendarView === 'day' ? null : calendarView);
    setCalendarView('day');
  }

  function moveCalendarPeriod(amount: -1 | 1) {
    setSelectedDate((currentDate) => (
      calendarView === 'week'
        ? addDaysToDateKey(currentDate || todayKey(), amount * 7)
        : addMonthsToDateKey(currentDate || todayKey(), amount)
    ));
  }

  const calendarPeriodLabel = calendarView === 'week'
    ? `${new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' }).format(new Date(`${weekDateKeys[0]}T00:00:00`))} - ${new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' }).format(new Date(`${weekDateKeys[6]}T00:00:00`))}`
    : formatKoreanMonth(selectedDate);

  const history = useMemo(
    () => meals.filter((meal) => meal.meal_date !== selectedDate).slice(0, 12),
    [meals, selectedDate],
  );
  const isFavoritesPaneVisible = !isRecipeBookEnabled || archiveTab === 'favorites';
  const isRecipePaneVisible = isRecipeBookEnabled && archiveTab === 'recipes';
  const favoriteGroups = useMemo(() => groupFavorites(templates), [templates]);
  const favorites = useMemo(() => favoriteGroups.map((group) => group.template), [favoriteGroups]);
  const filteredTemplates = useMemo(
    () => filterTemplatesByName(favorites, favoriteSearchQuery),
    [favoriteSearchQuery, favorites],
  );

  function findFavoriteByMenuName(menuName: string) {
    const normalizedName = menuName.trim();
    if (!normalizedName) return undefined;
    return templates.find((template) => template.menu_name.trim() === normalizedName)
      || favorites.find((template) => isSameMenuSet(template.menu_name, normalizedName));
  }

  /** 화면에 하나로 묶여 보이는 즐겨찾기들의 id. 하나만 지우면 똑같은 것이 다시 나타난다. */
  function favoriteGroupIds(templateId: string) {
    return favoriteGroups.find((group) => group.ids.includes(templateId))?.ids || [templateId];
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    try {
      (document.activeElement as HTMLElement | null)?.blur();
      await signIn(email, password);
      const profile = await getCurrentProfile();
      if (!profile?.display_name) {
        throw new Error('프로필 정보가 없어요. profile 자동 생성 트리거가 적용됐는지 확인해주세요.');
      }
      const households = await fetchMyHouseholds();
      setCurrentProfile(profile);
      setCurrentHousehold(households[0] || null);
      setIsAuthed(true);
    } catch (error) {
      setMessage(toKoreanAuthError(error, '로그인에 실패했어요.'));
    }
  }

  async function handleSignUp(event: FormEvent) {
    event.preventDefault();
    const name = displayName.trim();
    if (!name) {
      setMessage('이름을 입력해주세요.');
      return;
    }

    try {
      console.info('[dobob signup] submit:start', { email, displayName: name });
      const signUpResult = await signUp(email, password, name);
      console.info('[dobob signup] auth:done', {
        hasUser: Boolean(signUpResult.user),
        hasSession: Boolean(signUpResult.session),
        userId: signUpResult.user?.id,
      });

      if (!signUpResult.session) {
        setMessage(
          '회원가입은 요청됐지만 로그인 세션이 생성되지 않았어요. Supabase Authentication > Email에서 Confirm email이 OFF인지 확인해주세요.',
        );
        return;
      }

      let profile = await getCurrentProfile();
      if (!profile?.display_name) {
        console.warn('[dobob signup] profile:missing_after_signup_try_ensure');
        profile = await ensureProfile(name);
      }

      if (!profile?.display_name) {
        console.warn('[dobob signup] profile:missing_after_ensure');
        setMessage('회원가입은 됐지만 프로필 생성 확인에 실패했어요. 잠시 후 로그인해보거나 profiles trigger를 확인해주세요.');
        setAuthMode('login');
        return;
      }
      console.info('[dobob signup] profile:ready', { profileId: profile.id });
      setCurrentProfile(profile);
      setCurrentHousehold(null);
      setIsAuthed(true);
      setMessage('');
    } catch (error) {
      console.error('[dobob signup] failed', error);
      setMessage(toKoreanAuthError(error, '회원가입에 실패했어요.'));
    }
  }

  async function handleCreateHousehold(event: FormEvent) {
    event.preventDefault();
    const name = householdName.trim();
    if (!name) {
      setMessage('우리집 이름을 입력해주세요.');
      return;
    }

    try {
      const household = await createHousehold(name);
      setCurrentHousehold({ ...household, role: 'owner' });
      setHouseholdName('');
      setMessage('');
    } catch (error) {
      console.error(error);
      setMessage(error instanceof Error ? error.message : '우리집을 만들지 못했어요.');
    }
  }

  async function handleJoinHousehold(event: FormEvent) {
    event.preventDefault();
    const code = inviteCode.trim();
    if (!code) {
      setMessage('초대코드를 입력해주세요.');
      return;
    }

    try {
      const household = await joinHousehold(code);
      setCurrentHousehold({ ...household, role: 'member' });
      setInviteCode('');
      setMessage('');
    } catch (error) {
      console.error(error);
      setMessage(error instanceof Error ? error.message : '초대코드를 확인해주세요.');
    }
  }

  async function handleSaveHouseholdName(event: FormEvent) {
    event.preventDefault();
    if (!currentHousehold || !canEditHouseholdName || isSavingHouseholdName) return;

    const nextName = householdNameDraft.trim();
    if (!nextName) {
      setMessage('우리집 이름을 입력해주세요.');
      return;
    }

    if (nextName === currentHousehold.name) {
      setHouseholdNameDraft(currentHousehold.name);
      setIsEditingHouseholdName(false);
      return;
    }

    try {
      setIsSavingHouseholdName(true);
      const updatedHousehold = await updateHouseholdName(currentHousehold.id, nextName);
      setCurrentHousehold({
        ...currentHousehold,
        ...updatedHousehold,
        role: currentHousehold.role,
      });
      setHouseholdNameDraft(updatedHousehold.name);
      setIsEditingHouseholdName(false);
      setMessage('우리집 이름을 수정했어요.');
    } catch (error) {
      console.error('[dobob household] update name failed', error);
      setMessage(error instanceof Error ? error.message : '우리집 이름을 수정하지 못했어요.');
    } finally {
      setIsSavingHouseholdName(false);
    }
  }

  async function handleCopyInviteLink() {
    if (!currentHousehold) return;
    const link = inviteLink(currentHousehold.invite_code);

    try {
      await navigator.clipboard.writeText(link);
      setMessage('초대 링크를 복사했어요.');
      setIsMenuOpen(false);
    } catch (error) {
      console.error(error);
      setMessage(link);
    }
  }

  async function handleShareInviteLink() {
    if (!currentHousehold) return;
    const link = inviteLink(currentHousehold.invite_code);

    if (!navigator.share) {
      await handleCopyInviteLink();
      return;
    }

    try {
      await navigator.share({
        title: '도밥도밥 초대',
        text: `${currentHousehold.name} 냉장고 보드에 초대할게요.`,
        url: link,
      });
      setIsMenuOpen(false);
    } catch (error) {
      console.info('[dobob invite] share canceled or failed', error);
    }
  }

  // 앱을 다시 설치했거나 계정을 바꿨으면 알림 받을 기기를 새로 등록한다.
  useEffect(() => {
    if (!isAuthed || !householdId) return;
    syncPushSubscription()
      .catch((error) => console.error('[dobob push] sync failed', error))
      .then(() => fetchPushReadyUserIds(householdId))
      .then(setPushReadyUserIds)
      .catch((error) => console.error('[dobob push] ready check failed', error));
  }, [isAuthed, householdId]);

  async function handleTestPush() {
    try {
      const sent = await sendTestPush(householdId);
      setMessage(sent > 0 ? '알림을 보냈어요. 잠시 뒤 폰에 떠요.' : '받을 기기가 없어요. 알림을 먼저 켜주세요.');
    } catch (error) {
      console.error('[dobob push] test failed', error);
      setMessage('알림을 보내지 못했어요. 알림 설정을 확인해주세요.');
    }
  }

  async function handleSignOut() {
    await removePushSubscription().catch((error) => console.error('[dobob push] remove failed', error));
    await signOut();
  }

  async function handleEnablePush() {
    try {
      await registerPushSubscription();
      setPushStatus(getPushStatus());
      setMessage('알림을 켰어요. 우리집 메모 알림을 보내드릴게요.');
      setIsNotificationOpen(false);
    } catch (error) {
      console.error('[dobob push] subscribe failed', error);
      setPushStatus(getPushStatus());
      setMessage(error instanceof Error ? error.message : '알림 설정을 완료하지 못했어요.');
    }
  }

  async function handleSaveDisplayName(event: FormEvent) {
    event.preventDefault();
    const nextName = settingsDisplayName.trim();
    if (!nextName) {
      setMessage('이름을 입력해주세요.');
      return;
    }

    try {
      const updatedProfile = await updateProfileDisplayName(nextName);
      setCurrentProfile(updatedProfile);
      setProfiles((current) => current.map((profile) => (
        profile.id === updatedProfile.id ? updatedProfile : profile
      )));
      setMessage('이름을 저장했어요.');
    } catch (error) {
      console.error('[dobob profile] update display name failed', error);
      setMessage(error instanceof Error ? error.message : '이름을 저장하지 못했어요.');
    }
  }

  async function handleSetRecipeBookStatus(
    status: 'enabled' | 'disabled',
    successMessage: string,
    nextArchiveTab: 'favorites' | 'recipes' = 'favorites',
  ) {
    if (!currentProfile || isSavingRecipeBookStatus) return;

    try {
      setIsSavingRecipeBookStatus(true);
      const updatedProfile = await updateProfileRecipeBookStatus(status);
      setCurrentProfile(updatedProfile);
      setProfiles((current) => current.map((profile) => (
        profile.id === updatedProfile.id ? updatedProfile : profile
      )));
      setArchiveTab(status === 'enabled' ? nextArchiveTab : 'favorites');
      setMessage(successMessage);
    } catch (error) {
      console.error('[dobob recipe] update recipe book status failed', error);
      setMessage(error instanceof Error ? error.message : '레시피북 설정을 저장하지 못했어요.');
    } finally {
      setIsSavingRecipeBookStatus(false);
    }
  }

  async function handleLogout() {
    await handleSignOut();
    setCurrentProfile(null);
    setCurrentHousehold(null);
    setIsAuthed(false);
    setIsMenuOpen(false);
  }

  /** 우리집을 나가거나 탈퇴하기 전에, 기록이 어떻게 되는지 먼저 보여준다. */
  function openLeaveRequest(kind: LeaveRequest['kind']) {
    setLeaveRequest({ kind, isLast: Boolean(currentHousehold) && profiles.length === 1 });
  }

  async function handleConfirmLeave() {
    if (!leaveRequest) return;
    const { kind, isLast } = leaveRequest;
    try {
      if (kind === 'account') {
        await deleteMyAccount(isLast);
        await removePushSubscription().catch((error) => console.error('[dobob push] remove failed', error));
        await signOutLocally();
        setMessage('탈퇴했어요. 그동안 고마웠어요.');
      } else if (currentHousehold) {
        await leaveHousehold(currentHousehold.id, isLast);
        setMessage('우리집에서 나왔어요.');
      }
      setLeaveRequest(null);
      setCurrentHousehold(null);
      setMeals([]);
      setMonthMeals([]);
      setMenuIcons({});
      setTemplates([]);
      setRecipes([]);
      setProfiles([]);
      setEditing(null);
      setInput(defaultInput);
      setActiveTab('home');
    } catch (error) {
      if (error instanceof LastMemberError) {
        // 그 사이 다른 사람이 먼저 나갔다. 바뀐 내용을 보여주고 다시 묻는다.
        setLeaveRequest({ kind, isLast: true });
        return;
      }
      console.error('[dobob household] leave failed', error);
      setLeaveRequest(null);
      setMessage(error instanceof Error && error.message.includes('준비 중')
        ? error.message
        : kind === 'account' ? '탈퇴하지 못했어요. 잠시 후 다시 해주세요.' : '나가지 못했어요. 잠시 후 다시 해주세요.');
    }
  }

  async function handleHqLogTest(action: 'snack_save' | 'meal_save' | 'memo_create') {
    const labels = {
      snack_save: '간식 저장 실패',
      meal_save: '식사 저장 실패',
      memo_create: '메모 저장 실패',
    };
    const label = labels[action];

    setHqTestStatus(`${label} 로그 전송 중...`);
    const sent = await logToHq({
      level: 'error',
      category: 'save',
      action,
      message: `${label} (development test)`,
      detail: {
        source: 'dobob-dobob development test panel',
        simulated: true,
      },
      page: '/',
      userId: currentProfile?.id,
      memo: JSON.stringify({ test: true, action }),
    });
    setHqTestStatus(sent ? `${label} 로그를 전송했습니다.` : `${label} 로그 전송에 실패했습니다. 콘솔을 확인하세요.`);
  }

  /** icon이 null이면 자동으로 되돌린다. */
  async function handlePickMenuIcon(menuName: string, icon: string | null) {
    const name = menuName.trim();
    if (!householdId || !name) return;
    const previousIcons = menuIcons;
    const { [name]: _previousIcon, ...restIcons } = menuIcons;
    setMenuIcons(icon ? { ...restIcons, [name]: icon } : restIcons);
    try {
      if (icon) {
        await saveMenuIcon(householdId, name, icon);
      } else {
        await deleteMenuIcon(householdId, name);
      }
      setMessage(icon ? '그림을 바꿨어요' : '자동 그림으로 되돌렸어요');
    } catch (error) {
      console.error('[dobob icon] save failed', error);
      setMenuIcons(previousIcons);
      setMessage('그림을 바꾸지 못했어요');
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    // 등록 버튼을 연달아 눌러도 한 번만 저장한다.
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      await submitMeal();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function submitMeal() {
    if (!currentProfile || !currentHousehold) {
      setMessage('로그인과 우리집 정보를 확인해주세요.');
      return;
    }
    const menuName = input.menu_name.trim();
    if (!menuName) {
      setMessage(input.slot === 'snack' ? '메뉴명을 입력해주세요.' : '메뉴를 하나 이상 적어주세요.');
      requestAnimationFrame(() => {
        document.querySelector<HTMLInputElement>('#meal-menu-name, .composition-name-input')?.focus();
        document.querySelector('.form-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return;
    }
    if (input.slot !== 'snack') {
      const invalidCompositionIndex = input.items.findIndex((item) => {
        return !item.name.trim() && (
          item.storage_tags.length > 0 ||
          item.location.trim() ||
          item.prep.trim() ||
          item.amount.trim() ||
          item.prep_tags.length > 0
        );
      });

      if (invalidCompositionIndex >= 0) {
        setMessage('메뉴 이름을 적어주세요.');
        requestAnimationFrame(() => {
          document
            .querySelector<HTMLInputElement>(`.composition-name-input[data-item-index="${invalidCompositionIndex}"]`)
            ?.focus();
          document.querySelector('.form-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        return;
      }
    }

    try {
      console.info('[dobob meal] submit:start', {
        householdId,
        authorId: currentProfile.id,
        editingId: editing?.id,
        menuName: input.menu_name,
        itemCount: input.items.length,
        items: input.items,
      });
      const normalizedInput = compactMealInput(input, menuName);
      console.log('[dobob meal] normalized input before save', {
        normalizedInput,
        slot: normalizedInput.slot,
        meal_type: (normalizedInput as Record<string, unknown>).meal_type,
        category: (normalizedInput as Record<string, unknown>).category,
        mission_type: (normalizedInput as Record<string, unknown>).mission_type,
      });
      const savedMeal = await upsertMeal(householdId, normalizedInput, currentProfile.id, editing?.id);
      const editingMealId = editing?.id;
      const linkedFavorite = editing ? findFavoriteByMenuName(editing.menu_name) : undefined;
      if (linkedFavorite) {
        try {
          const updatedTemplate = await saveTemplate(householdId, normalizedInput, currentProfile.id, linkedFavorite.id);
          setTemplates((prev) => [updatedTemplate, ...prev.filter((template) => template.id !== updatedTemplate.id)]);
        } catch (favoriteError) {
          console.warn('[dobob template] sync after meal edit failed', {
            error: favoriteError,
            templateId: linkedFavorite.id,
            mealId: editingMealId,
          });
        }
      }
      console.info('[dobob meal] submit:success');
      setMeals((prev) => {
        const withoutPrevious = prev.filter((meal) => meal.id !== savedMeal.id);
        return [savedMeal, ...withoutPrevious];
      });
      setEditing(null);
      setInput({ ...defaultInput, slot: input.slot });
      setMessage(input.slot === 'snack'
        ? editing ? '간식을 수정했어요' : '간식을 등록했어요'
        : editing ? '식사를 수정했어요' : '식사를 등록했어요');
      switchTab('home');
      try {
        await refresh();
      } catch (refreshError) {
        console.warn('[dobob meal] submit:refresh warning', {
          error: refreshError,
          savedMealId: savedMeal.id,
          householdId,
        });
      }
    } catch (error) {
      console.error('[dobob meal] submit:failed', {
        error,
        rawError: error,
        errorMessage: error instanceof Error ? error.message : undefined,
        householdId,
        authorId: currentProfile.id,
        editingId: editing?.id,
        input,
        normalizedInput: compactMealInput(input, menuName),
      });
      void logToHq({
        level: 'error',
        category: 'save',
        action: input.slot === 'snack' ? 'snack_save' : 'meal_save',
        message: input.slot === 'snack' ? 'Snack save failed' : 'Meal save failed',
        detail: error,
        page: '/',
        userId: currentProfile.id,
        memo: JSON.stringify({
          householdId,
          editingId: editing?.id ?? null,
          slot: input.slot,
          menuName,
        }),
      });
      setMessage(input.slot === 'snack'
        ? editing ? '간식을 수정하지 못했어요' : '간식을 등록하지 못했어요'
        : editing ? '식사를 수정하지 못했어요' : '식사를 등록하지 못했어요');
      requestAnimationFrame(() => {
        document.querySelector('.form-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }

  async function handleSaveFavorite(source: MealInput) {
    if (!currentProfile || !currentHousehold) return;
    const menuName = source.menu_name.trim();
    if (!menuName) {
      setMessage('메뉴명을 먼저 입력해주세요.');
      return;
    }
    if (source.slot !== 'snack') {
      const hasNamelessComposition = source.items.some((item) => (
        !item.name.trim() &&
        (
          item.storage_tags.length > 0 ||
          item.location.trim() ||
          item.prep.trim() ||
          item.amount.trim() ||
          item.prep_tags.length > 0
        )
      ));
      if (hasNamelessComposition) {
        setMessage('메뉴 구성명을 입력해주세요.');
        return;
      }
    }

    const normalizedInput = compactMealInput(source, menuName);
    const existingTemplate = findFavoriteByMenuName(menuName);

    try {
      if (existingTemplate) {
        const previousTemplates = templates;
        const idsToDelete = favoriteGroupIds(existingTemplate.id);
        setTemplates((prev) => prev.filter((template) => !idsToDelete.includes(template.id)));
        try {
          await deleteTemplates(idsToDelete);
          setMessage('즐겨찾기를 해제했어요');
          await refresh();
        } catch (deleteError) {
          setTemplates(previousTemplates);
          throw deleteError;
        }
        return;
      }

      const savedTemplate = await saveTemplate(
        householdId,
        {
          menu_name: menuName,
          note: normalizedInput.note,
          items: normalizedInput.items,
        },
        currentProfile.id,
      );
      setTemplates((prev) => [savedTemplate, ...prev.filter((template) => template.id !== savedTemplate.id)]);
      setMessage('즐겨찾기에 저장했어요');
      await refresh();
    } catch (error) {
      console.error('[dobob template] save failed', error);
      setMessage(existingTemplate ? '즐겨찾기를 해제하지 못했어요' : '즐겨찾기에 저장하지 못했어요');
    }
  }

  async function handleDeleteTemplate(template: MenuTemplate) {
    const idsToDelete = favoriteGroupIds(template.id);
    if (!confirm(idsToDelete.length > 1
      ? `똑같은 즐겨찾기가 ${idsToDelete.length}개 있어요. 모두 삭제할까요?`
      : '이 즐겨찾기를 삭제할까요?')) return;
    try {
      await deleteTemplates(idsToDelete);
      setMessage('즐겨찾기를 해제했어요');
      await refresh();
    } catch (error) {
      console.error('[dobob template] delete failed', error);
      setMessage('즐겨찾기를 해제하지 못했어요');
    }
  }

  function enterTemplateSelectMode() {
    setIsTemplateSelectMode(true);
    setSelectedTemplateIds([]);
  }

  function cancelTemplateSelectMode() {
    setIsTemplateSelectMode(false);
    setSelectedTemplateIds([]);
  }

  function toggleTemplateSelection(templateId: string) {
    setSelectedTemplateIds((prev) => (
      prev.includes(templateId) ? prev.filter((id) => id !== templateId) : [...prev, templateId]
    ));
  }

  function toggleAllTemplates() {
    setSelectedTemplateIds((prev) => (
      prev.length === favorites.length ? [] : favorites.map((template) => template.id)
    ));
  }

  async function handleDeleteSelectedTemplates() {
    if (selectedTemplateIds.length === 0) return;
    if (!confirm('선택한 항목을 삭제할까요?')) return;
    const idsToDelete = selectedTemplateIds.flatMap(favoriteGroupIds);
    const previousTemplates = templates;
    try {
      setTemplates((prev) => prev.filter((template) => !idsToDelete.includes(template.id)));
      await deleteTemplates(idsToDelete);
      setMessage('선택한 항목을 삭제했어요');
      cancelTemplateSelectMode();
      await refresh();
    } catch (error) {
      setTemplates(previousTemplates);
      console.error('[dobob template] bulk delete failed', { error, templateIds: idsToDelete });
      setMessage('선택한 항목을 삭제하지 못했어요');
    }
  }

  async function handleAddTemplateToday(template: MenuTemplate) {
    if (!currentProfile || !currentHousehold) return;
    try {
      const templateInput = templateToInput(template, { meal_date: selectedDate, slot: input.slot });
      await upsertMeal(
        householdId,
        compactMealInput(templateInput, templateInput.menu_name.trim()),
        currentProfile.id,
      );
      switchTab('home');
      setMessage('식사를 불러왔어요');
      await refresh();
    } catch (error) {
      console.error('[dobob template] add today failed', error);
      setMessage('식사를 불러오지 못했어요');
    }
  }

  function handleCopyMeal(meal: MealMission) {
    setEditing(null);
    setInput(toMenuRowsInput(mealToInput(meal, { meal_date: selectedDate })));
    switchTab('write');
    setMessage('지난 식사를 불러왔어요. 날짜와 시간대만 살짝 고쳐 저장해보세요.');
  }

  async function handleAddMemo(): Promise<FridgeMemo | null> {
    const body = memoBody.trim();
    if (!body) return null;

    if (!currentProfile || !currentHousehold) {
      console.error('[dobob memo] missing auth or household', {
        hasProfile: Boolean(currentProfile),
        hasHousehold: Boolean(currentHousehold),
        householdId,
      });
      setMessage('로그인과 우리집 정보를 확인해주세요.');
      return null;
    }

    try {
      console.info('[dobob memo] add:start', {
        householdId,
        authorId: currentProfile.id,
        length: body.length,
      });
      const savedMemo = await upsertMemo(householdId, { text: body }, currentProfile.id);
      console.info('[dobob memo] add:success', {
        memoId: savedMemo.id,
        householdId: savedMemo.household_id,
      });
      setMemos((prev) => [savedMemo, ...prev]);
      void notifyHouseholdPush({
        kind: 'memo_created',
        householdId,
        title: `${currentProfile.display_name}님이 새 메모를 등록했어요`,
        body,
        url: '/',
        sourceId: savedMemo.id,
      }).catch((pushError) => {
        console.warn('[dobob push] memo notification failed', pushError);
      });
      setMemoBody('');
      setMessage('메모를 남겼어요');
      void refresh(Math.max(memos.length + 1, MEMO_PAGE_SIZE));
      return savedMemo;
    } catch (error) {
      console.error('[dobob memo] add:failed', {
        error,
        householdId,
        authorId: currentProfile.id,
        text: body,
      });
      void logToHq({
        level: 'error',
        category: 'save',
        action: 'memo_create',
        message: 'Memo save failed',
        detail: error,
        page: '/',
        userId: currentProfile.id,
        memo: JSON.stringify({
          householdId,
          length: body.length,
        }),
      });
      setMessage('메모를 남기지 못했어요');
      return null;
    }
  }

  function handleMemoSubmit(event: FormEvent) {
    event.preventDefault();
    handleAddMemo();
  }

  async function handleDeleteMeal(meal: MealMission) {
    const isSnack = meal.slot === 'snack';
    if (!confirm(isSnack ? '이 간식을 삭제할까요?' : '이 식사를 삭제할까요?')) return;
    try {
      await deleteMeal(meal.id);
      setMeals((prev) => prev.filter((item) => item.id !== meal.id));
      setMonthMeals((prev) => prev.filter((item) => item.id !== meal.id));
      if (editing?.id === meal.id) {
        setEditing(null);
        setInput({ ...defaultInput });
      }
      setMessage(isSnack ? '간식을 삭제했어요' : '식사를 삭제했어요');
      await refresh();
    } catch (error) {
      console.error('[dobob meal] delete failed', error);
      setMessage(isSnack ? '간식을 삭제하지 못했어요' : '식사를 삭제하지 못했어요');
    }
  }

  async function handleDeleteMemo(memo: FridgeMemo) {
    if (!confirm('이 메모를 삭제할까요?')) return;
    try {
      await deleteMemo(memo.id);
      setMemos((prev) => prev.filter((item) => item.id !== memo.id));
      setMessage('메모를 삭제했어요');
      await refresh(Math.max(memos.length, MEMO_PAGE_SIZE));
    } catch (error) {
      console.error('[dobob memo] delete failed', error);
      setMessage('메모를 삭제하지 못했어요');
    }
  }

  function enterMemoSelectMode(memoId?: string) {
    setIsMemoSelectMode(true);
    if (memoId) {
      setSelectedMemoIds((prev) => (prev.includes(memoId) ? prev : [...prev, memoId]));
    }
  }

  function toggleMemoSelection(memoId: string) {
    setSelectedMemoIds((prev) =>
      prev.includes(memoId) ? prev.filter((id) => id !== memoId) : [...prev, memoId],
    );
  }

  function selectAllVisibleMemos() {
    setIsMemoSelectMode(true);
    setSelectedMemoIds(memos.map((memo) => memo.id));
  }

  function clearMemoSelection() {
    setSelectedMemoIds([]);
  }

  function cancelMemoSelection() {
    setIsMemoSelectMode(false);
    setSelectedMemoIds([]);
  }

  async function handleDeleteSelectedMemos() {
    if (selectedMemoIds.length === 0) return;
    if (!confirm('선택한 항목을 삭제할까요?')) return;
    try {
      await deleteMemos(selectedMemoIds);
      setMemos((prev) => prev.filter((memo) => !selectedMemoIds.includes(memo.id)));
      setMessage('선택한 항목을 삭제했어요');
      const nextLimit = Math.max(memos.length, MEMO_PAGE_SIZE);
      cancelMemoSelection();
      await refresh(nextLimit);
    } catch (error) {
      console.error('[dobob memo] bulk delete failed', {
        error,
        selectedMemoIds,
        householdId,
      });
      setMessage('선택한 항목을 삭제하지 못했어요');
    }
  }

  async function handleLoadMoreMemos() {
    if (!currentHousehold || isMemoLoading || !hasMoreMemos) return;
    try {
      setIsMemoLoading(true);
      const result = await fetchMemos(currentHousehold.id, memos.length, MEMO_PAGE_SIZE);
      setMemos((prev) => [...prev, ...result.memos]);
      setHasMoreMemos(result.hasMore);
    } catch (error) {
      console.error('[dobob memo] load more failed', {
        error,
        householdId: currentHousehold.id,
        offset: memos.length,
      });
      setMessage(error instanceof Error ? error.message : '메모를 더 불러오지 못했어요.');
    } finally {
      setIsMemoLoading(false);
    }
  }

  async function handleUpdateMemo(memo: FridgeMemo, text: string) {
    const body = text.trim();
    if (!body) {
      setMessage('메모 내용을 입력해주세요.');
      return false;
    }

    if (!currentProfile || !currentHousehold) {
      setMessage('로그인과 우리집 정보를 확인해주세요.');
      return false;
    }

    try {
      console.info('[dobob memo] update:start', {
        memoId: memo.id,
        householdId,
        authorId: memo.author_id || currentProfile.id,
        length: body.length,
      });
      const savedMemo = await upsertMemo(
        householdId,
        { text: body },
        memo.author_id || currentProfile.id,
        memo.id,
      );
      setMemos((prev) =>
        prev.map((item) =>
          item.id === memo.id
            ? { ...item, text: savedMemo.text, author_id: savedMemo.author_id }
            : item,
        ),
      );
      setMessage('메모를 수정했어요');
      await refresh(Math.max(memos.length, MEMO_PAGE_SIZE));
      return true;
    } catch (error) {
      console.error('[dobob memo] update:failed', {
        error,
        memoId: memo.id,
        householdId,
        text: body,
      });
      void logToHq({
        level: 'error',
        category: 'save',
        action: 'memo_update',
        message: 'Memo save failed',
        detail: error,
        page: '/',
        userId: currentProfile.id,
        memo: JSON.stringify({
          householdId,
          memoId: memo.id,
          length: body.length,
        }),
      });
      setMessage('메모를 수정하지 못했어요');
      return false;
    }
  }

  async function handleScheduleMemoReminder(memo: FridgeMemo, remindAt: string) {
    if (!currentProfile || !currentHousehold) {
      setMessage('로그인과 우리집 정보를 확인해주세요.');
      return false;
    }
    if (new Date(remindAt).getTime() <= Date.now()) {
      setMessage('지난 시간이에요. 앞으로 올 시간으로 골라주세요.');
      return false;
    }

    try {
      await scheduleMemoReminder({
        memoId: memo.id,
        householdId,
        senderId: currentProfile.id,
        remindAt: new Date(remindAt).toISOString(),
      });
      setMessage('알림을 예약했어요.');
      await refresh(Math.max(memos.length, MEMO_PAGE_SIZE));
      return true;
    } catch (error) {
      console.error('[dobob memo] schedule reminder failed', {
        error,
        memoId: memo.id,
        remindAt,
        householdId,
      });
      setMessage(error instanceof Error ? error.message : '알림을 예약하지 못했어요.');
      return false;
    }
  }

  async function handleCancelMemoReminder(memo: FridgeMemo) {
    try {
      await cancelMemoReminder(memo.id);
      setMemoReminders((prev) => prev.filter((reminder) => reminder.memo_id !== memo.id));
      setMessage('알림 예약을 취소했어요.');
      return true;
    } catch (error) {
      console.error('[dobob memo] cancel reminder failed', error);
      setMessage('알림 예약을 취소하지 못했어요.');
      return false;
    }
  }

  function startEdit(meal?: MealMission, slot?: MealSlot) {
    if (meal) {
      setEditing(meal);
      setInput(toMenuRowsInput(mealToInput(meal)));
    } else {
      setEditing(null);
      setInput({ ...defaultInput, meal_date: selectedDate, slot: slot || 'breakfast' });
    }
    switchTab('write');
  }

  function applyTemplate(template: MenuTemplate) {
    console.info('[dobob template] apply', {
      templateId: template.id,
      menuName: template.menu_name,
      itemCount: template.items.length,
    });
    // 전에 수정하던 식사를 덮어쓰지 않게, 항상 새 식사로 불러온다.
    setEditing(null);
    setInput(toMenuRowsInput(templateToInput(template, {
      meal_date: selectedDate,
      slot: input.slot === 'snack' ? 'breakfast' : input.slot,
    })));
    switchTab('write');
  }

  if (isAuthLoading || !isUiReady) {
    return (
      <main className="auth-shell">
        <section className="login-card">
          <FoodIcon className="app-mark-image" icon="onigiri" size={112} />
          <h1 className="brand-title">도밥도밥</h1>
          <p className="login-copy">식사 · 간식 · 메모</p>
        </section>
      </main>
    );
  }

  if (!isAuthed) {
    return (
      <main className="auth-shell">
        <section className="login-card">
          <FoodIcon className="app-mark-image" icon="onigiri" size={112} />
          <h1 className="brand-title">{authMode === 'login' ? '도밥도밥' : '회원가입'}</h1>
          <p className="login-copy">
            식사 · 간식 · 메모
          </p>
          {pendingInviteCode && (
            <p className="invite-hint">
              초대 링크 #{pendingInviteCode}로 들어왔어요. 로그인하면 자동으로 참여해요.
            </p>
          )}
          <form onSubmit={authMode === 'login' ? handleLogin : handleSignUp} className="login-form">
            {authMode === 'signup' && (
              <label>
                이름
                <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
              </label>
            )}
            <label>
              이메일
              <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required />
            </label>
            <label>
              비밀번호
              <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required />
            </label>
            <button className="primary-button" type="submit">{authMode === 'login' ? '로그인' : '회원가입'}</button>
          </form>
          {message && <p className="error-text">{message}</p>}
          <button
            className="auth-switch"
            type="button"
            onClick={() => {
              setAuthMode(authMode === 'login' ? 'signup' : 'login');
              setMessage('');
            }}
          >
            {authMode === 'login' ? '계정이 없나요? 회원가입' : '이미 계정이 있나요? 로그인'}
          </button>
        </section>
      </main>
    );
  }

  if (!currentHousehold) {
    return (
      <main className="auth-shell onboarding-shell">
        <section className="login-card">
          <FoodIcon className="app-mark-image" icon="onigiri" size={112} />
          <p className="eyebrow">함께 쓰는 냉장고</p>
          <h1 className="brand-title">우리집 시작하기</h1>
          <p className="login-copy">
            {currentProfile?.display_name}님, 새로 만들거나 초대코드로 참여해주세요.
          </p>
          {pendingInviteCode && (
            <p className="invite-hint">
              {isJoiningInvite
                ? `초대 링크 #${pendingInviteCode}로 참여하는 중이에요.`
                : `초대 링크 #${pendingInviteCode}로 참여할 준비가 됐어요.`}
            </p>
          )}

          <div className="onboarding-grid">
            <form className="login-form onboarding-card" onSubmit={handleCreateHousehold}>
              <h2>우리집 만들기</h2>
              <p>식사와 메모를 함께 볼 공간을 만들어요.</p>
              <label>
                우리집 이름
                <input
                  value={householdName}
                  onChange={(event) => setHouseholdName(event.target.value)}
                  placeholder="예: 우리집 냉장고"
                />
              </label>
              <button className="primary-button" type="submit">만들기</button>
            </form>

            <form className="login-form onboarding-card" onSubmit={handleJoinHousehold}>
              <h2>초대코드로 참여</h2>
              <p>초대받은 집에 들어가요.</p>
              <label>
                초대코드
                <input
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                  placeholder="예: DOBAB7"
                />
              </label>
              <button className="primary-button secondary" type="submit">참여하기</button>
            </form>
          </div>

          {message && <p className="error-text">{message}</p>}
          <button
            className="auth-switch"
            type="button"
            onClick={async () => {
              await handleSignOut();
              setCurrentProfile(null);
              setCurrentHousehold(null);
              setIsAuthed(false);
              setMessage('');
            }}
          >
            다른 계정으로 로그인
          </button>
          <button className="auth-switch" type="button" onClick={() => openLeaveRequest('account')}>
            회원 탈퇴
          </button>
        </section>
        {leaveRequest && (
          <LeaveSheet request={leaveRequest} onClose={() => setLeaveRequest(null)} onConfirm={handleConfirmLeave} />
        )}
      </main>
    );
  }

  return (
    <MenuIconContext.Provider value={menuIcons}>
    <main className="app-shell">
      <header className="app-header">
        <button className="header-icon" aria-label="메뉴" onClick={() => setIsMenuOpen((open) => !open)}>
          <UiIcon name="menu" size={26} />
        </button>
        {isMenuOpen && (
          <div className="header-menu">
            <button type="button" onClick={handleCopyInviteLink}>
              초대 링크 복사
            </button>
            <button type="button" onClick={handleShareInviteLink}>
              공유하기
            </button>
            <button
              type="button"
              onClick={async () => {
                await handleSignOut();
                setCurrentProfile(null);
                setCurrentHousehold(null);
                setIsAuthed(false);
                setIsMenuOpen(false);
              }}
            >
              로그아웃
            </button>
          </div>
        )}
        <div className="brand-logo">
          <span className="brand-title">도밥도밥</span>
        </div>
        {currentProfile && (
          <p className="current-user">
            {currentProfile.display_name} · {currentHousehold.name} #{currentHousehold.invite_code}
          </p>
        )}
        <button
          className="header-icon notify-icon"
          aria-label="알림"
          onClick={() => setIsNotificationOpen((open) => !open)}
        >
          <UiIcon name="bell" size={26} />
        </button>
        {isNotificationOpen && (
          <div className="notification-menu">
            <p>
              {pushStatus === 'granted'
                ? '메모 알림이 켜져 있어요.'
                : pushStatus === 'denied'
                  ? '알림 권한이 꺼져 있어요. 브라우저 설정에서 다시 켜주세요.'
                  : pushStatus === 'unsupported'
                    ? needsHomeScreenForPush()
                      ? '아이폰은 홈 화면에 추가한 도밥도밥에서 알림을 켤 수 있어요.'
                      : '이 브라우저는 메모 알림을 지원하지 않아요.'
                    : '메모에 예약한 알림을 받을 수 있어요.'}
            </p>
            {pushStatus !== 'granted' && pushStatus !== 'unsupported' && pushStatus !== 'missing-key' && (
              <button type="button" onClick={handleEnablePush}>
                알림 켜기
              </button>
            )}
          </div>
        )}
      </header>

      {message && <p className="app-message">{message}</p>}

      <section className="main-content">
        {activeTab === 'home' && (
          <>
          <section className="mission-head home-date-section">
            <div className="home-date-controls">
              <div className="calendar-view-toggle" role="tablist" aria-label="홈 보기 방식">
                <button
                  className={calendarView === 'day' ? 'active' : ''}
                  type="button"
                  role="tab"
                  aria-selected={calendarView === 'day'}
                  onClick={() => selectCalendarView('day')}
                >
                  일일
                </button>
                <button
                  className={calendarView === 'week' ? 'active' : ''}
                  type="button"
                  role="tab"
                  aria-selected={calendarView === 'week'}
                  onClick={() => selectCalendarView('week')}
                >
                  주간
                </button>
                <button
                  className={calendarView === 'month' ? 'active' : ''}
                  type="button"
                  role="tab"
                  aria-selected={calendarView === 'month'}
                  onClick={() => selectCalendarView('month')}
                >
                  월간
                </button>
              </div>
              {calendarView === 'day' ? (
                <div className="date-navigator" aria-label="날짜 이동">
                  <button className="date-step-button" type="button" onClick={() => moveSelectedDate(-1)} aria-label="이전 날짜">
                    <UiIcon name="prev" size={18} />
                  </button>
                  <label className="date-picker-control">
                    <span className="date-picker-button">{formatKoreanDate(selectedDate)}</span>
                    <input
                      className="date-picker-input"
                      value={selectedDate}
                      onChange={(event) => setSelectedDate(event.target.value || todayKey())}
                      type="date"
                      aria-label="날짜 선택"
                    />
                  </label>
                  <button className="date-step-button" type="button" onClick={() => moveSelectedDate(1)} aria-label="다음 날짜">
                    <UiIcon name="next" size={18} />
                  </button>
                </div>
              ) : (
              <div className="home-calendar-panel">
                <div className="home-calendar-header">
                  <button
                    className="calendar-period-button"
                    type="button"
                    onClick={() => moveCalendarPeriod(-1)}
                    aria-label={calendarView === 'week' ? '이전 주' : '이전 달'}
                  >
                    <UiIcon name="prev" size={20} />
                  </button>
                  <strong>{calendarPeriodLabel}</strong>
                  <button
                    className="calendar-period-button"
                    type="button"
                    onClick={() => moveCalendarPeriod(1)}
                    aria-label={calendarView === 'week' ? '다음 주' : '다음 달'}
                  >
                    <UiIcon name="next" size={20} />
                  </button>
                </div>
                {calendarView === 'week' ? (
                    <div className="calendar-week-grid" role="grid" aria-label="주간 달력">
                      {weekDateKeys.map((dateKey) => {
                        const dateMeals = weekMealsByDate.get(dateKey) || [];

                        return (
                          <button
                            className={`calendar-week-day${dateKey === todayDateKey ? ' today' : ''}`}
                            key={dateKey}
                            type="button"
                            onClick={() => selectCalendarDate(dateKey)}
                            aria-label={formatKoreanDate(dateKey)}
                            aria-current={dateKey === todayDateKey ? 'date' : undefined}
                          >
                            <span className="calendar-week-date">
                              <span className={`calendar-weekday${weekendClass(dateKey)}`}>
                                {new Intl.DateTimeFormat('ko-KR', { weekday: 'short' }).format(new Date(`${dateKey}T00:00:00`))}
                              </span>
                              <strong>{Number(dateKey.slice(-2))}</strong>
                            </span>
                            <span className="calendar-week-meals">
                              {dateMeals.length > 0 ? dateMeals.map((meal) => (
                                <span className={`calendar-week-meal tone-${meal.slot}`} key={meal.id}>
                                  <span className="calendar-week-slot">{slotLabel[meal.slot]}</span>
                                  <MenuNames names={splitMenuNames(meal.menu_name)} iconSize={28} />
                                </span>
                              )) : (
                                <span className="calendar-week-empty">등록 없음</span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                ) : (
                    <>
                      <div className="calendar-weekday-header" aria-hidden="true">
                        {['월', '화', '수', '목', '금', '토', '일'].map((weekday) => (
                          <span
                            className={weekday === '토' ? 'is-saturday' : weekday === '일' ? 'is-sunday' : undefined}
                            key={weekday}
                          >
                            {weekday}
                          </span>
                        ))}
                      </div>
                      <div className="calendar-month-grid" role="grid" aria-label="월간 달력">
                        {monthCalendarDates.map(({ dateKey, isCurrentMonth }) => {
                          const dayIcon = foodIconByDate.get(dateKey);

                          return (
                          <button
                            className={`calendar-day${dateKey === todayDateKey ? ' today' : ''}${isCurrentMonth ? '' : ' outside-month'}`}
                            key={dateKey}
                            type="button"
                            onClick={() => selectCalendarDate(dateKey)}
                            aria-label={formatKoreanDate(dateKey)}
                            aria-current={dateKey === todayDateKey ? 'date' : undefined}
                          >
                            <span className={`calendar-day-number${isCurrentMonth ? weekendClass(dateKey) : ''}`}>{Number(dateKey.slice(-2))}</span>
                            {dayIcon && <FoodIcon icon={dayIcon} size={36} />}
                          </button>
                          );
                        })}
                      </div>
                    </>
                )}
              </div>
              )}
            </div>
            {calendarView === 'day' && (
              <div className="home-meal-heading">
                <h2>식사</h2>
                <button className="section-add-button" type="button" onClick={() => startEdit()}>+ 추가</button>
              </div>
            )}
          </section>

          {calendarView === 'day' && (
          <>
          <section className="today-grid">
            {todayMeals.length > 0 ? (
              todayMeals.map((meal) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  slot={meal.slot}
                  onEdit={() => startEdit(meal)}
                  onDelete={() => handleDeleteMeal(meal)}
                  isFavorite={Boolean(findFavoriteByMenuName(meal.menu_name))}
                  onFavorite={() => handleSaveFavorite(mealToInput(meal))}
                />
              ))
            ) : (
              <InlineEmptyNote text="아직 등록된 식사가 없어요" icon="empty-meal" />
            )}
          </section>

          <section className="snack-board">
            <div className="section-title compact">
              <div>
                <h2>간식</h2>
              </div>
              <button className="section-add-button" type="button" onClick={() => startEdit(undefined, 'snack')}>+ 추가</button>
            </div>
            {todaySnacks.length > 0 ? (
              <div className="snack-list">
                {todaySnacks.map((snack) => (
                  <SnackCard
                    key={snack.id}
                    snack={snack}
                    onEdit={() => startEdit(snack)}
                    onDelete={() => handleDeleteMeal(snack)}
                  />
                ))}
              </div>
            ) : (
              <InlineEmptyNote text="아직 등록된 간식이 없어요" icon="empty-snack" />
            )}
          </section>

          <FridgeMemoBoard
            memos={memos}
            reminders={memoReminders}
            memoBody={memoBody}
            setMemoBody={setMemoBody}
            onSubmit={handleMemoSubmit}
            onAdd={handleAddMemo}
            authorName={authorName}
            currentName={currentProfile?.display_name || ''}
            onUpdate={handleUpdateMemo}
            onScheduleReminder={handleScheduleMemoReminder}
            onCancelReminder={handleCancelMemoReminder}
            partners={profiles.filter((profile) => profile.id !== currentProfile?.id)}
            pushReadyUserIds={pushReadyUserIds}
            onDelete={handleDeleteMemo}
            hasMore={hasMoreMemos}
            isLoadingMore={isMemoLoading}
            onLoadMore={handleLoadMoreMemos}
            isSelectMode={isMemoSelectMode}
            selectedIds={selectedMemoIds}
            onEnterSelectMode={enterMemoSelectMode}
            onToggleSelect={toggleMemoSelection}
            onSelectAll={selectAllVisibleMemos}
            onClearSelection={clearMemoSelection}
            onDeleteSelected={handleDeleteSelectedMemos}
            onCancelSelect={cancelMemoSelection}
          />
          </>
          )}
          </>
        )}

        {activeTab === 'write' && (
          <MealForm
            input={input}
            editing={editing}
            templates={favorites}
            setInput={setInput}
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            pickedIconOf={(menuName) => pickedIcon(menuIcons, menuName)}
            onPickIcon={canPickMenuIcon ? handlePickMenuIcon : undefined}
            onTemplate={applyTemplate}
            onAddTemplateToday={handleAddTemplateToday}
            onDeleteTemplate={handleDeleteTemplate}
          />
        )}

        {activeTab === 'history' && (
          <section className="stack">
            {history.length === 0 && <EmptyNote text="아직 지난 식사가 없어요" icon="empty-meal" />}
            {history.map((meal) => (
              <MealCard key={meal.id} meal={meal} slot={meal.slot} compact onEdit={() => startEdit(meal)} onDelete={() => handleDeleteMeal(meal)} isFavorite={Boolean(findFavoriteByMenuName(meal.menu_name))} onFavorite={() => handleSaveFavorite(mealToInput(meal))} />
            ))}
          </section>
        )}

        {activeTab === 'templates' && (
          <section className="stack favorite-page">
            <div className="favorite-page-head">
              <div>
                <p className="eyebrow">{isRecipeBookEnabled ? '함께 모아두는 메뉴' : '빠르게 불러오는 메뉴'}</p>
                <h2>{isRecipeBookEnabled ? '보관함' : '즐겨찾기'}</h2>
              </div>
              {isFavoritesPaneVisible && templates.length > 0 && !isTemplateSelectMode && (
                <button className="select-mode-button" type="button" onClick={enterTemplateSelectMode}>
                  선택
                </button>
              )}
            </div>

            {isRecipeBookEnabled && (
              <div className="archive-tabs" role="tablist" aria-label="보관함">
                <button
                  type="button"
                  className={archiveTab === 'favorites' ? 'active' : ''}
                  onClick={() => setArchiveTab('favorites')}
                  role="tab"
                  aria-selected={archiveTab === 'favorites'}
                >
                  즐겨찾기
                </button>
                <button
                  type="button"
                  className={archiveTab === 'recipes' ? 'active' : ''}
                  onClick={() => {
                    cancelTemplateSelectMode();
                    setArchiveTab('recipes');
                  }}
                  role="tab"
                  aria-selected={archiveTab === 'recipes'}
                >
                  레시피북
                </button>
              </div>
            )}

            {!isRecipeBookEnabled && recipeBookStatus === 'never_enabled' && (
              <section className="recipe-start-card">
                <div>
                  <strong>링크로 레시피를 정리해보세요</strong>
                  <p>인스타그램·유튜브·블로그 링크를 붙여넣으면 재료와 조리순서를 보기 좋게 정리해드려요.</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSetRecipeBookStatus('enabled', '레시피북을 시작했어요.', 'recipes')}
                  disabled={isSavingRecipeBookStatus}
                >
                  레시피북 시작하기
                </button>
              </section>
            )}

            {!isRecipeBookEnabled && recipeBookStatus === 'disabled' && (
              <button
                className="recipe-reactivate-button"
                type="button"
                onClick={() => handleSetRecipeBookStatus('enabled', '레시피북을 다시 표시했어요.', 'recipes')}
                disabled={isSavingRecipeBookStatus}
              >
                레시피북 숨김 중 · 다시 보기
              </button>
            )}

            {isFavoritesPaneVisible && isTemplateSelectMode && (
              <div className="memo-select-bar favorite-select-bar">
                <button type="button" onClick={cancelTemplateSelectMode}>← 취소</button>
                <strong>{selectedTemplateIds.length}개 선택됨</strong>
                <div className="memo-select-actions">
                  <button type="button" onClick={toggleAllTemplates}>
                    {selectedTemplateIds.length === favorites.length ? '전체 해제' : '전체 선택'}
                  </button>
                  <button type="button" className="danger" disabled={selectedTemplateIds.length === 0} onClick={handleDeleteSelectedTemplates}>
                    삭제
                  </button>
                </div>
              </div>
            )}

            {isFavoritesPaneVisible && (
              <>
                {templates.length > 0 && (
                  <label className="crayon-search">
                    <UiIcon name="search" />
                    <input
                      value={favoriteSearchQuery}
                      onChange={(event) => setFavoriteSearchQuery(event.target.value)}
                      placeholder="예: 김밥, 미역국"
                      aria-label="즐겨찾기 검색"
                    />
                  </label>
                )}
                {templates.length === 0 && <EmptyNote text="아직 즐겨찾기한 식사가 없어요" icon="empty-meal" />}
                {templates.length > 0 && filteredTemplates.length === 0 && (
                  <p className="favorite-search-empty">검색 결과가 없어요</p>
                )}
                {filteredTemplates.map((template) => (
                  <TemplateCard
                    key={template.id}
                    template={template}
                    onApply={() => applyTemplate(template)}
                    onDelete={() => handleDeleteTemplate(template)}
                    isSelectMode={isTemplateSelectMode}
                    isSelected={selectedTemplateIds.includes(template.id)}
                    onToggleSelect={() => toggleTemplateSelection(template.id)}
                  />
                ))}
                {isTemplateSelectMode && (
                  <div className="favorite-delete-dock">
                    <button type="button" disabled={selectedTemplateIds.length === 0} onClick={handleDeleteSelectedTemplates}>
                      선택한 항목 삭제
                    </button>
                  </div>
                )}
              </>
            )}

            {isRecipePaneVisible && (
              <section className="recipe-book-pane">
                {recipes.length === 0 ? (
                  <div className="recipe-empty-card">
                    <strong>아직 저장된 레시피가 없어요</strong>
                    <p>우리집에서 함께 볼 레시피 보관함이에요. 링크 정리 기능은 다음 단계에서 붙일게요.</p>
                  </div>
                ) : (
                  <div className="recipe-list">
                    {recipes.map((recipe) => (
                      <article className="recipe-card" key={recipe.id}>
                        <strong>{recipe.title}</strong>
                        <small>
                          {[authorName(recipe.author_id), recipe.created_at && formatMemoTime(recipe.created_at)].filter(Boolean).join(' · ')}
                        </small>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </section>
        )}

        {activeTab === 'family' && (
          <section className="utility-page family-page">
            <div className="utility-page-head">
              <p className="eyebrow">함께 쓰는 공간</p>
              <h2>우리집</h2>
            </div>

            <section className="utility-card family-summary-card">
              <div className="household-name-block">
                <div className="household-name-header">
                  <span className="utility-label">우리집 이름</span>
                  {canEditHouseholdName && !isEditingHouseholdName && (
                    <button
                      className="inline-edit-button"
                      type="button"
                      onClick={() => {
                        setHouseholdNameDraft(currentHousehold.name);
                        setIsEditingHouseholdName(true);
                      }}
                    >
                      수정
                    </button>
                  )}
                </div>
                {isEditingHouseholdName ? (
                  <form className="household-name-form" onSubmit={handleSaveHouseholdName}>
                    <input
                      value={householdNameDraft}
                      onChange={(event) => setHouseholdNameDraft(event.target.value)}
                      aria-label="우리집 이름"
                      disabled={isSavingHouseholdName}
                    />
                    <div>
                      <button type="submit" disabled={isSavingHouseholdName}>
                        {isSavingHouseholdName ? '저장 중' : '저장'}
                      </button>
                      <button
                        type="button"
                        disabled={isSavingHouseholdName}
                        onClick={() => {
                          setHouseholdNameDraft(currentHousehold.name);
                          setIsEditingHouseholdName(false);
                        }}
                      >
                        취소
                      </button>
                    </div>
                  </form>
                ) : (
                  <h3>{currentHousehold.name}</h3>
                )}
              </div>
              <div className="invite-code-block">
                <span className="utility-label">초대코드</span>
                <strong>#{currentHousehold.invite_code}</strong>
              </div>
              <div className="invite-link-row">
                <span>{inviteLink(currentHousehold.invite_code)}</span>
                <button type="button" onClick={handleCopyInviteLink}>초대 링크 복사</button>
              </div>
            </section>

            <section className="utility-card">
              <div className="utility-section-head">
                <h3>참여 멤버</h3>
                <span>{profiles.length}명</span>
              </div>
              <div className="member-list">
                {profiles.map((profile) => (
                  <div className="member-row" key={profile.id}>
                    <span className="member-avatar" aria-hidden="true">{profile.display_name.slice(0, 1)}</span>
                    <div>
                      <strong>{profile.display_name}</strong>
                      {profile.id === currentProfile?.id && <small>나</small>}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <button
              className="quiet-danger-button"
              type="button"
              onClick={() => openLeaveRequest('household')}
            >
              우리집 나가기
            </button>
          </section>
        )}

        {activeTab === 'settings' && (
          <section className="utility-page settings-page">
            <div className="utility-page-head">
              <p className="eyebrow">도밥도밥 설정</p>
              <h2>설정</h2>
            </div>

            <section className="utility-card">
              <h3>내 정보</h3>
              <form className="settings-name-form" onSubmit={handleSaveDisplayName}>
                <label htmlFor="settings-display-name">이름</label>
                <div>
                  <input
                    id="settings-display-name"
                    value={settingsDisplayName}
                    onChange={(event) => setSettingsDisplayName(event.target.value)}
                    placeholder="이름을 입력해주세요"
                  />
                  <button type="submit">저장</button>
                </div>
              </form>
            </section>

            <section className="utility-card">
              <div className="utility-section-head">
                <div>
                  <h3>메모 알림</h3>
                  <p>{pushStatus === 'granted' ? '알림이 켜져 있어요.' : '알림이 꺼져 있어요.'}</p>
                </div>
                <UiIcon name="bell" size={26} />
              </div>
              <div className="settings-action-row">
                <button type="button" onClick={handleEnablePush} disabled={pushStatus === 'granted'}>
                  {pushStatus === 'granted' ? '알림 켜짐' : '알림 켜기'}
                </button>
                <button type="button" onClick={handleTestPush}>알림 테스트</button>
              </div>
            </section>

            <section className="utility-card recipe-setting-card">
              <div className="utility-section-head">
                <div>
                  <h3>레시피북</h3>
                  <p>{isRecipeBookEnabled ? '보관함에서 레시피북을 보고 있어요.' : '필요할 때만 보관함에 표시해요.'}</p>
                </div>
                <UiIcon name="nav-star" size={26} />
              </div>
              <div className="settings-action-row">
                {isRecipeBookEnabled ? (
                  <button
                    type="button"
                    onClick={() => handleSetRecipeBookStatus('disabled', '레시피북을 숨겼어요.')}
                    disabled={isSavingRecipeBookStatus}
                  >
                    레시피북 끄기
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSetRecipeBookStatus('enabled', '레시피북을 켰어요.', 'recipes')}
                    disabled={isSavingRecipeBookStatus}
                  >
                    레시피북 켜기
                  </button>
                )}
              </div>
            </section>

            <section className="utility-card app-info-card">
              <h3>앱 정보</h3>
              <dl>
                <div><dt>버전</dt><dd>v0.1.0</dd></div>
                <div><dt>사용 폰트</dt><dd>온글잎 박다현체</dd></div>
              </dl>
              <p>폰트 저작권은 ㈜보이저엑스와 손글씨 제공자에게 있습니다.</p>
            </section>

            {import.meta.env.DEV && (
              <section className="utility-card hq-test-card">
                <div className="utility-section-head">
                  <div>
                    <h3>HQ 로그 테스트</h3>
                    <p>개발 환경에서만 표시됩니다.</p>
                  </div>
                </div>
                <div className="settings-action-row">
                  <button type="button" onClick={() => void handleHqLogTest('snack_save')}>간식 실패</button>
                  <button type="button" onClick={() => void handleHqLogTest('meal_save')}>식사 실패</button>
                  <button type="button" onClick={() => void handleHqLogTest('memo_create')}>메모 실패</button>
                </div>
                {hqTestStatus && <p className="hq-test-status" role="status">{hqTestStatus}</p>}
              </section>
            )}

            <section className="utility-card account-card">
              <h3>계정</h3>
              <button type="button" onClick={handleLogout}>
                로그아웃
              </button>
            </section>
            <button className="quiet-danger-button" type="button" onClick={() => openLeaveRequest('account')}>
              회원 탈퇴
            </button>
          </section>
        )}
      </section>

      {leaveRequest && (
        <LeaveSheet request={leaveRequest} onClose={() => setLeaveRequest(null)} onConfirm={handleConfirmLeave} />
      )}
      <nav className="bottom-nav" ref={bottomNavRef} aria-label="주 메뉴">
        <TabButton active={activeTab === 'history'} label="지난" icon="history" onClick={() => switchTab('history')} />
        <TabButton active={activeTab === 'templates'} label={isRecipeBookEnabled ? '보관함' : '즐겨찾기'} icon="star" onClick={() => switchTab('templates')} />
        <TabButton active={activeTab === 'home'} label="홈" icon="home" onClick={() => switchTab('home')} />
        <TabButton active={activeTab === 'family'} label="우리집" icon="family" onClick={() => switchTab('family')} />
        <TabButton active={activeTab === 'settings'} label="설정" icon="settings" onClick={() => switchTab('settings')} />
      </nav>
    </main>
    </MenuIconContext.Provider>
  );
}

type LeaveRequest = { kind: 'household' | 'account'; isLast: boolean };

function LeaveSheet({
  request,
  onClose,
  onConfirm,
}: {
  request: LeaveRequest;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [isWorking, setIsWorking] = useState(false);
  const isAccount = request.kind === 'account';
  useBackStep(true, onClose);

  async function confirm() {
    setIsWorking(true);
    await onConfirm();
    setIsWorking(false);
  }

  return (
    <div className="reminder-sheet-backdrop" onClick={isWorking ? undefined : onClose}>
      <section
        className="reminder-sheet leave-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="leave-sheet-title">{isAccount ? '정말 탈퇴할까요?' : '우리집에서 나갈까요?'}</h3>
        {request.isLast ? (
          <p className="leave-warning">지금 혼자 쓰고 있어서 식사, 간식, 메모, 즐겨찾기가 모두 지워져요. 되돌릴 수 없어요.</p>
        ) : isAccount ? (
          <p>이름과 이메일이 지워지고 되돌릴 수 없어요. 함께 쓰던 식사와 메모는 남은 사람이 계속 볼 수 있어요.</p>
        ) : (
          <p>식사와 메모는 남은 사람이 계속 볼 수 있어요. 초대코드가 있으면 다시 들어올 수 있어요.</p>
        )}
        <div className="reminder-sheet-actions">
          <button type="button" onClick={onClose} disabled={isWorking}>취소</button>
          <button type="button" onClick={confirm} disabled={isWorking}>
            {isAccount ? '탈퇴하기' : request.isLast ? '모두 지우고 나가기' : '나가기'}
          </button>
        </div>
      </section>
    </div>
  );
}

function MealCard({
  meal,
  slot,
  compact,
  onEdit,
  onDelete,
  isFavorite,
  onFavorite,
}: {
  meal?: MealMission;
  slot: MealSlot;
  compact?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  isFavorite?: boolean;
  onFavorite?: () => void;
}) {
  const menuIcon = useMenuIcon();
  if (!meal) return null;

  const { rows, comments, sharedStorage } = slot === 'snack'
    ? { rows: [{ name: meal.menu_name, storage_tags: meal.items.flatMap((item) => item.storage_tags) }], comments: [], sharedStorage: [] }
    : getMenuDisplay(meal.menu_name, meal.items);
  const note = addMenuComments(meal.note, comments);

  return (
    <article className={`meal-card tone-${slot}`}>
      <div className="card-title">
        <span className="meal-card-date">
          <span className="meal-slot-badge" data-meal-slot={slot}>{slotLabel[slot]}</span>
          {compact && formatKoreanDate(meal.meal_date)}
        </span>
        <div className="card-actions">
          <button className="ghost-button" onClick={onEdit} aria-label="수정">
            <UiIcon name="act-edit" size={23} />
          </button>
          {onFavorite && (
            <button
              className="ghost-button"
              onClick={onFavorite}
              aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 저장'}
              title={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 저장'}
            >
              <UiIcon name={isFavorite ? 'star-on' : 'star-off'} />
            </button>
          )}
          <button className="ghost-button" onClick={onDelete} aria-label="삭제">
            <UiIcon name="act-trash" size={23} />
          </button>
        </div>
      </div>
      <div className="menu-rows">
        {rows.map((row, index) => (
          <div className="menu-row" key={index}>
            <FoodIcon icon={menuIcon(row.name, slot === 'snack' ? 'snack' : 'meal')} size={rows.length > 1 ? 49 : 58} />
            <h3>{row.name}</h3>
            <StorageChips values={row.storage_tags} />
          </div>
        ))}
      </div>
      <StorageChips values={sharedStorage} />
      {note && <p className="meal-note">{note}</p>}
    </article>
  );
}

function TemplateCard({
  template,
  onApply,
  onDelete,
  isSelectMode,
  isSelected,
  onToggleSelect,
}: {
  template: MenuTemplate;
  onApply: () => void;
  onDelete: () => void;
  isSelectMode: boolean;
  isSelected: boolean;
  onToggleSelect: () => void;
}) {
  const handleCardClick = () => {
    if (isSelectMode) {
      onToggleSelect();
      return;
    }
    onApply();
  };

  return (
    <article
      className={`template-card ${isSelectMode ? 'selectable' : ''} ${isSelected ? 'selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={handleCardClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleCardClick();
        }
      }}
    >
      {isSelectMode && (
        <span className="template-check" aria-hidden="true">
          {isSelected ? '✓' : ''}
        </span>
      )}
      <FavoriteSummary template={template} />
      {!isSelectMode && (
        <div className="template-actions">
          <button type="button" onClick={(event) => { event.stopPropagation(); onDelete(); }} aria-label="즐겨찾기 삭제">
            <UiIcon name="act-trash" size={23} />
          </button>
        </div>
      )}
    </article>
  );
}

/** 즐겨찾기 한 줄. 메뉴마다 그림과 이름을 보여주고, 메뉴 이름에 없는 내용만 아래에 덧붙인다.
 * 보관 위치는 어느 메뉴 것인지 알 수 없어서 여기서는 빼고, 불러온 뒤 메뉴마다 보여준다. */
function FavoriteSummary({ template }: { template: MenuTemplate }) {
  const note = favoriteNote(template);
  return (
    <div className="favorite-summary">
      <MenuNames names={favoriteMenuNames(template)} iconSize={38} />
      {note && <small>{note}</small>}
    </div>
  );
}

function SnackCard({
  snack,
  onEdit,
  onDelete,
}: {
  snack: MealMission;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const menuIcon = useMenuIcon();
  const snackStorageTags = snack.items.flatMap((item) => item.storage_tags);
  const pressTimerRef = useRef<number | null>(null);
  const didLongPressRef = useRef(false);

  function clearPressTimer() {
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  }

  function startLongPress() {
    clearPressTimer();
    didLongPressRef.current = false;
    const timer = window.setTimeout(() => {
      pressTimerRef.current = null;
      didLongPressRef.current = true;
      onDelete();
    }, 650);
    pressTimerRef.current = timer;
  }

  function handleClick() {
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }
    onEdit();
  }

  return (
    <button
      className="snack-row"
      type="button"
      onClick={handleClick}
      onMouseDown={startLongPress}
      onMouseUp={clearPressTimer}
      onMouseLeave={clearPressTimer}
      onTouchStart={startLongPress}
      onTouchEnd={clearPressTimer}
      onTouchCancel={clearPressTimer}
      aria-label={`${snack.menu_name} 수정. 길게 누르면 삭제`}
    >
      <FoodIcon icon={menuIcon(snack.menu_name, 'snack')} size={52} />
      <div className="snack-row-main">
        <strong>{snack.menu_name}</strong>
        {(snackStorageTags.length > 0 || snack.note) && (
          <span className="snack-row-meta">
            <StorageChips values={snackStorageTags} />
            {snack.note}
          </span>
        )}
      </div>
      <time>{formatMemoTime(snack.created_at || new Date().toISOString())}</time>
    </button>
  );
}

function FridgeMemoBoard({
  memos,
  reminders,
  memoBody,
  setMemoBody,
  onSubmit,
  onAdd,
  authorName,
  currentName,
  onUpdate,
  onScheduleReminder,
  onCancelReminder,
  partners,
  pushReadyUserIds,
  onDelete,
  hasMore,
  isLoadingMore,
  onLoadMore,
  isSelectMode,
  selectedIds,
  onEnterSelectMode,
  onToggleSelect,
  onSelectAll,
  onClearSelection,
  onDeleteSelected,
  onCancelSelect,
}: {
  memos: FridgeMemo[];
  reminders: MemoReminder[];
  memoBody: string;
  setMemoBody: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onAdd: () => Promise<FridgeMemo | null>;
  authorName: (authorId?: string | null) => string;
  currentName: string;
  onUpdate: (memo: FridgeMemo, text: string) => Promise<boolean>;
  onScheduleReminder: (memo: FridgeMemo, remindAt: string) => Promise<boolean>;
  onCancelReminder: (memo: FridgeMemo) => Promise<boolean>;
  partners: Profile[];
  /** 알림을 켠 멤버. 아직 확인할 수 없으면 null */
  pushReadyUserIds: string[] | null;
  onDelete: (memo: FridgeMemo) => void;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  isSelectMode: boolean;
  selectedIds: string[];
  onEnterSelectMode: (memoId?: string) => void;
  onToggleSelect: (memoId: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  onCancelSelect: () => void;
}) {
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState('');
  const [isInlineSaving, setIsInlineSaving] = useState(false);
  const [reminderMemo, setReminderMemo] = useState<FridgeMemo | null>(null);
  const [customReminderAt, setCustomReminderAt] = useState('');
  useBackStep(reminderMemo !== null, closeReminderSheet);

  function bindLongPress(memoId: string) {
    let timer: number | undefined;
    return {
      onPointerDown: () => {
        timer = window.setTimeout(() => onEnterSelectMode(memoId), 520);
      },
      onPointerUp: () => {
        if (timer) window.clearTimeout(timer);
      },
      onPointerLeave: () => {
        if (timer) window.clearTimeout(timer);
      },
      onContextMenu: (event: MouseEvent) => {
        event.preventDefault();
        onEnterSelectMode(memoId);
      },
    };
  }

  function startInlineEdit(memo: FridgeMemo) {
    setInlineEditingId(memo.id);
    setInlineDraft(memo.text);
  }

  function cancelInlineEdit() {
    setInlineEditingId(null);
    setInlineDraft('');
  }

  async function saveInlineEdit(memo: FridgeMemo) {
    try {
      setIsInlineSaving(true);
      const ok = await onUpdate(memo, inlineDraft);
      if (ok) cancelInlineEdit();
    } finally {
      setIsInlineSaving(false);
    }
  }

  function toLocalDateTimeValue(date: Date) {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
  }

  function presetReminder(hour: number, dayOffset = 0) {
    const date = new Date();
    date.setDate(date.getDate() + dayOffset);
    date.setHours(hour, 0, 0, 0);
    if (date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
    return toLocalDateTimeValue(date);
  }

  function reminderBadge(memoId: string) {
    const reminder = reminders.find((item) => item.memo_id === memoId && item.status === 'pending');
    if (!reminder) return '';
    const remindAt = new Date(reminder.remind_at);
    const isToday = remindAt.toDateString() === new Date().toDateString();
    return new Intl.DateTimeFormat('ko-KR', {
      ...(isToday ? {} : { month: 'long', day: 'numeric' }),
      hour: 'numeric',
      minute: '2-digit',
    }).format(remindAt);
  }

  async function saveReminder(remindAt: string) {
    if (!reminderMemo) return;
    const ok = await onScheduleReminder(reminderMemo, remindAt);
    if (ok) {
      setReminderMemo(null);
      setCustomReminderAt('');
    }
  }

  function openReminderSheet(memo: FridgeMemo) {
    setReminderMemo(memo);
    const reminder = reminders.find((item) => item.memo_id === memo.id && item.status === 'pending');
    setCustomReminderAt(toLocalDateTimeValue(reminder
      ? new Date(reminder.remind_at)
      : new Date(Date.now() + 60 * 60 * 1000)));
  }

  /** 메모를 남기고 바로 알림 시간을 고른다. */
  async function addMemoWithReminder() {
    const memo = await onAdd();
    if (memo) openReminderSheet(memo);
  }

  function reminderTargetText() {
    if (partners.length === 0) return '다른 사람이 우리집에 들어오면 알림을 보낼 수 있어요.';
    const names = partners.map((partner) => `${partner.display_name}님`).join(', ');
    if (!pushReadyUserIds) return `${names}에게 보내요.`;
    const offNames = partners
      .filter((partner) => !pushReadyUserIds.includes(partner.id))
      .map((partner) => `${partner.display_name}님`);
    return offNames.length > 0
      ? `아직 ${offNames.join(', ')} 폰에 알림이 꺼져 있어요. 그 폰에서 설정 탭의 알림 켜기를 눌러야 받아요.`
      : `${names} 폰으로 알림이 가요.`;
  }

  function closeReminderSheet() {
    setReminderMemo(null);
    setCustomReminderAt('');
  }

  return (
    <section className="memo-board">
      <div className="section-title">
        <div>
          <h2>메모</h2>
          {currentName && <p className="author-line">작성자 {currentName}</p>}
        </div>
        {!isSelectMode && (
          <div className="section-actions">
            {memos.length > 0 && (
              <button className="select-mode-button" type="button" onClick={() => onEnterSelectMode()}>
                선택
              </button>
            )}
          </div>
        )}
      </div>
      {isSelectMode && (
        <div className="memo-select-bar">
          <button type="button" onClick={onCancelSelect}>
            ← 취소
          </button>
          <strong>{selectedIds.length}개 선택됨</strong>
          <div className="memo-select-actions">
            <button type="button" onClick={selectedIds.length === memos.length ? onClearSelection : onSelectAll}>
              {selectedIds.length === memos.length ? '전체 해제' : '전체 선택'}
            </button>
            <button
              className="danger"
              type="button"
              onClick={onDeleteSelected}
              disabled={selectedIds.length === 0}
            >
              삭제
            </button>
          </div>
        </div>
      )}
      <form id="memo-form" className="memo-form" onSubmit={onSubmit}>
        <div className="memo-input-row">
          <input
            value={memoBody}
            onChange={(event) => setMemoBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onAdd();
              }
            }}
            maxLength={80}
            placeholder="예: 우유 사 오기"
            aria-label="메모"
          />
          <button
            className="memo-quick-add-button"
            type="button"
            aria-label="메모 남기고 알림 예약"
            title="메모 남기고 알림 예약"
            disabled={!memoBody.trim()}
            onClick={addMemoWithReminder}
          >
            <UiIcon name="bell" />
          </button>
          <button className="memo-quick-add-button" type="submit" aria-label="메모 추가">
            <UiIcon name="plus" />
          </button>
        </div>
      </form>
      <div className="memo-notes">
        {memos.length === 0 && <EmptyNote text="아직 남긴 메모가 없어요" icon="empty-memo" />}
        {memos.map((memo) => {
          const isSelected = selectedIds.includes(memo.id);
          const isEditingInline = inlineEditingId === memo.id;
          return (
          <article
            className={`memo-note ${isSelectMode ? 'selectable' : ''} ${isSelected ? 'selected' : ''}`}
            key={memo.id}
            onClick={() => {
              if (isSelectMode) onToggleSelect(memo.id);
            }}
            {...(isEditingInline ? {} : bindLongPress(memo.id))}
          >
            {isSelectMode && (
              <span className="memo-checkbox" aria-hidden="true">
                {isSelected ? '✓' : ''}
              </span>
            )}
            {isEditingInline ? (
              <>
                <textarea
                  className="memo-inline-input"
                  value={inlineDraft}
                  onChange={(event) => setInlineDraft(event.target.value)}
                  maxLength={80}
                  autoFocus
                  onClick={(event) => event.stopPropagation()}
                />
                <div className="memo-inline-actions">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      saveInlineEdit(memo);
                    }}
                    disabled={isInlineSaving}
                  >
                    저장
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      cancelInlineEdit();
                    }}
                    disabled={isInlineSaving}
                  >
                    취소
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>{memo.text}</p>
                {reminderBadge(memo.id) && (
                  <span className="memo-reminder-badge">
                    <UiIcon name="bell" size={18} />
                    {reminderBadge(memo.id)}
                  </span>
                )}
                <div className="memo-note-foot">
                <footer>
                  <span>{authorName(memo.author_id)}</span>
                  <time>{formatMemoTime(memo.created_at)}</time>
                </footer>
                {!isSelectMode && <div className="memo-actions">
                  <button
                    type="button"
                    aria-label="메모 수정"
                    title="수정"
                    onClick={(event) => {
                      event.stopPropagation();
                      startInlineEdit(memo);
                    }}
                  >
                    <UiIcon name="act-edit" size={22} />
                  </button>
                  <button
                    type="button"
                    aria-label="메모 삭제"
                    title="삭제"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDelete(memo);
                    }}
                  >
                    <UiIcon name="act-trash" size={22} />
                  </button>
                  <button
                    type="button"
                    aria-label="알림 설정"
                    title="알림 설정"
                    onClick={(event) => {
                      event.stopPropagation();
                      openReminderSheet(memo);
                    }}
                  >
                    <UiIcon name="bell" size={22} />
                  </button>
                </div>}
                </div>
              </>
            )}
          </article>
          );
        })}
      </div>
      {memos.length > 0 && hasMore && (
        <button className="load-more-button" type="button" onClick={onLoadMore} disabled={isLoadingMore}>
          {isLoadingMore ? '불러오는 중' : '더보기'}
        </button>
      )}
      {reminderMemo && (
        <div className="reminder-sheet-backdrop" onClick={closeReminderSheet}>
          <div className="reminder-sheet" onClick={(event) => event.stopPropagation()}>
            <div>
              <p className="eyebrow">알림 설정</p>
              <h3>언제 알림을 보낼까요?</h3>
            </div>
            <p className="reminder-preview">{reminderMemo.text}</p>
            <p className="reminder-target">{reminderTargetText()}</p>
            <div className="reminder-options">
              <button className={customReminderAt === presetReminder(18) ? 'active' : ''} type="button" onClick={() => setCustomReminderAt(presetReminder(18))}>
                {new Date().getHours() < 18 ? '오늘' : '내일'} 오후 6시
              </button>
              <button className={customReminderAt === presetReminder(21) ? 'active' : ''} type="button" onClick={() => setCustomReminderAt(presetReminder(21))}>
                {new Date().getHours() < 21 ? '오늘' : '내일'} 오후 9시
              </button>
              <button className={customReminderAt === presetReminder(9, 1) ? 'active' : ''} type="button" onClick={() => setCustomReminderAt(presetReminder(9, 1))}>
                내일 오전 9시
              </button>
            </div>
            <label className="reminder-custom">
              <span>직접 설정</span>
              <input
                type="datetime-local"
                value={customReminderAt}
                onChange={(event) => setCustomReminderAt(event.target.value)}
              />
            </label>
            <div className="reminder-sheet-actions">
              {reminderBadge(reminderMemo.id) && (
                <button
                  type="button"
                  onClick={async () => {
                    if (await onCancelReminder(reminderMemo)) closeReminderSheet();
                  }}
                >
                  예약 취소
                </button>
              )}
              <button type="button" onClick={closeReminderSheet}>
                닫기
              </button>
              <button type="button" onClick={() => customReminderAt && saveReminder(customReminderAt)} disabled={!customReminderAt}>
                알림 예약
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function MealForm({
  input,
  editing,
  templates,
  setInput,
  onSubmit,
  isSubmitting,
  pickedIconOf,
  onPickIcon,
  onTemplate,
  onAddTemplateToday,
  onDeleteTemplate,
}: {
  input: MealInput;
  editing: MealMission | null;
  templates: MenuTemplate[];
  setInput: (input: MealInput) => void;
  onSubmit: (event: FormEvent) => void;
  isSubmitting: boolean;
  pickedIconOf: (menuName: string) => string | undefined;
  /** 없으면 '그림 바꾸기'를 보여주지 않는다. */
  onPickIcon?: (menuName: string, icon: string | null) => void;
  onTemplate: (template: MenuTemplate) => void;
  onAddTemplateToday: (template: MenuTemplate) => void;
  onDeleteTemplate: (template: MenuTemplate) => void;
}) {
  const suggestions = templates.filter((template) => template.menu_name.includes(input.menu_name)).slice(0, 4);
  const storageValues = input.items[0]?.storage_tags || [];
  const showMealSegmented = input.slot !== 'snack';
  const menuRows = input.items.length > 0 ? input.items : [{ ...defaultItem }];
  const menuRowListRef = useRef<HTMLDivElement>(null);
  const [focusRowIndex, setFocusRowIndex] = useState<number | null>(null);
  const menuIcon = useMenuIcon();
  const iconKind = input.slot === 'snack' ? 'snack' : 'meal';
  const [iconPickerMenuName, setIconPickerMenuName] = useState<string | null>(null);
  const [isFavoriteSheetOpen, setIsFavoriteSheetOpen] = useState(false);
  useBackStep(isFavoriteSheetOpen, () => setIsFavoriteSheetOpen(false));
  useBackStep(iconPickerMenuName !== null, () => setIconPickerMenuName(null));
  const [favoriteSheetQuery, setFavoriteSheetQuery] = useState('');
  const filteredFavoriteSheetTemplates = useMemo(
    () => filterTemplatesByName(templates, favoriteSheetQuery),
    [favoriteSheetQuery, templates],
  );

  function closeFavoriteSheet() {
    setIsFavoriteSheetOpen(false);
    setFavoriteSheetQuery('');
  }

  function applyFavorite(template: MenuTemplate) {
    onTemplate(template);
    closeFavoriteSheet();
  }

  function setSimpleStorage(value: StorageTag) {
    const nextStorageValues = storageValues.includes(value)
      ? storageValues.filter((storage) => storage !== value)
      : [...storageValues, value];

    setInput({
      ...input,
      items: [{
        ...(input.items[0] || defaultItem),
        storage_tags: nextStorageValues,
      }],
    });
  }

  useEffect(() => {
    if (focusRowIndex === null) return;
    menuRowListRef.current
      ?.querySelector<HTMLInputElement>(`[data-item-index="${focusRowIndex}"]`)
      ?.focus();
    setFocusRowIndex(null);
  }, [focusRowIndex]);

  function setMenuRows(items: MealMissionItemInput[]) {
    setInput({ ...input, items, menu_name: joinMenuNames(items) });
  }

  function updateItem(index: number, patch: Partial<MealMissionItemInput>) {
    setMenuRows(menuRows.map((item, itemIndex) => (
      itemIndex === index ? { ...item, ...patch } : item
    )));
  }

  function handleMenuRowKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    // 한글을 조합하는 중의 엔터는 글자를 확정하는 엔터라 넘긴다.
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (index < menuRows.length - 1) {
      setFocusRowIndex(index + 1);
    } else if (menuRows[index].name.trim()) {
      addItem();
    }
  }

  function toggleItemValue<T extends StorageTag | PrepTag>(values: T[], value: T) {
    return values.includes(value)
      ? values.filter((current) => current !== value)
      : [...values, value];
  }

  function addItem() {
    setMenuRows([...menuRows, { ...defaultItem }]);
    setFocusRowIndex(menuRows.length);
  }

  function removeItem(index: number) {
    setMenuRows(menuRows.filter((_, itemIndex) => itemIndex !== index));
  }

  return (
    <section className={`form-card tone-${input.slot}`}>
      <div className="form-title">
        <UiIcon name={input.slot === 'snack' ? 'empty-snack' : 'empty-meal'} size={48} />
        <h2>{editing ? `${slotLabel[input.slot]} 수정` : `${slotLabel[input.slot]} 등록`}</h2>
      </div>
      <form onSubmit={onSubmit} className="meal-form">
        {isFavoriteSheetOpen && (
          <div className="favorite-sheet-backdrop" role="presentation" onClick={closeFavoriteSheet}>
            <section className="favorite-sheet" role="dialog" aria-modal="true" aria-label="즐겨찾기" onClick={(event) => event.stopPropagation()}>
              <div className="favorite-sheet-header">
                <h3>즐겨찾기</h3>
                <button type="button" onClick={closeFavoriteSheet} aria-label="닫기">×</button>
              </div>
              {templates.length > 0 && (
                <label className="crayon-search">
                  <UiIcon name="search" />
                  <input
                    value={favoriteSheetQuery}
                    onChange={(event) => setFavoriteSheetQuery(event.target.value)}
                    placeholder="예: 김밥, 미역국"
                    aria-label="즐겨찾기 검색"
                    autoFocus
                  />
                </label>
              )}
              <div className="favorite-sheet-list">
                {templates.length === 0 && <p>아직 즐겨찾기한 식사가 없어요</p>}
                {templates.length > 0 && filteredFavoriteSheetTemplates.length === 0 && (
                  <p>검색 결과가 없어요</p>
                )}
                {filteredFavoriteSheetTemplates.map((template) => (
                  <button type="button" key={template.id} onClick={() => applyFavorite(template)}>
                    <FavoriteSummary template={template} />
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
        {showMealSegmented && <div className="segmented">
          {mealSlots.map((slot) => (
            <button
              type="button"
              key={slot}
              className={`meal-slot-tab ${input.slot === slot ? 'active' : ''}`}
              data-meal-slot={slot}
              onClick={() => setInput({ ...input, slot })}
            >
              {slotLabel[slot]}
            </button>
          ))}
        </div>}
        <div className="menu-name-field">
          <div className="menu-label-row">
            {input.slot === 'snack'
              ? <label htmlFor="meal-menu-name">메뉴명 <b>*</b></label>
              : <span>메뉴 <b>*</b></span>}
            <button
              className="favorite-mini-button"
              type="button"
              onClick={() => {
                setFavoriteSheetQuery('');
                setIsFavoriteSheetOpen(true);
              }}
              aria-label="즐겨찾기에서 불러오기"
              title="즐겨찾기에서 불러오기"
            >
              <UiIcon name="nav-star" size={20} />
              불러오기
            </button>
          </div>
          {input.slot === 'snack' ? (
            <input id="meal-menu-name" value={input.menu_name} onChange={(event) => setInput({ ...input, menu_name: event.target.value })} placeholder="예: 딸기 요거트" />
          ) : (
            <>
              <div className="composition-row-list" ref={menuRowListRef}>
                {menuRows.map((item, index) => (
                  <div className="composition-row" key={index}>
                    <button
                      className="menu-icon-button"
                      type="button"
                      disabled={!onPickIcon || !item.name.trim()}
                      onClick={() => setIconPickerMenuName(item.name.trim())}
                      aria-label={`${item.name.trim() || `메뉴 ${index + 1}`} 그림 바꾸기`}
                    >
                      {item.name.trim()
                        ? <FoodIcon icon={menuIcon(item.name)} size={38} />
                        : <UiIcon name="empty-meal" size={38} />}
                    </button>
                    <input
                      className="composition-name-input"
                      data-item-index={index}
                      value={item.name}
                      onChange={(event) => updateItem(index, { name: event.target.value })}
                      onKeyDown={(event) => handleMenuRowKeyDown(event, index)}
                      placeholder={menuPlaceholders[index % menuPlaceholders.length]}
                      aria-label={`메뉴 ${index + 1}`}
                      enterKeyHint="next"
                    />
                    <StorageButtons
                      label={`메뉴 ${index + 1} 보관 위치`}
                      options={compositionStorageOptions}
                      values={item.storage_tags}
                      onToggle={(value) => updateItem(index, {
                        storage_tags: toggleItemValue(item.storage_tags, value),
                      })}
                    />
                    {menuRows.length > 1 && (
                      <button className="composition-remove-button" type="button" onClick={() => removeItem(index)} aria-label={`메뉴 ${index + 1} 삭제`}>
                        <UiIcon name="act-trash" size={22} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="composition-foot">
                <button className="composition-add-button" type="button" onClick={addItem}>
                  + 메뉴 추가
                </button>
                {onPickIcon && input.menu_name.trim() && <small>그림을 누르면 바꿀 수 있어요</small>}
              </div>
            </>
          )}
        </div>
        {input.slot === 'snack' && input.menu_name.trim() && (
          <div className="icon-preview">
            <FoodIcon icon={menuIcon(input.menu_name, 'snack')} size={70} />
            <p>{pickedIconOf(input.menu_name) ? '직접 골랐어요' : '이름 보고 골랐어요'}</p>
            {onPickIcon && (
              <button className="pick-icon-button" type="button" onClick={() => setIconPickerMenuName(input.menu_name.trim())}>
                그림 바꾸기
              </button>
            )}
          </div>
        )}
        {iconPickerMenuName && onPickIcon && (
          <IconPicker
            currentIcon={menuIcon(iconPickerMenuName, iconKind)}
            canReset={Boolean(pickedIconOf(iconPickerMenuName))}
            onPick={(icon) => {
              onPickIcon(iconPickerMenuName, icon);
              setIconPickerMenuName(null);
            }}
            onReset={() => {
              onPickIcon(iconPickerMenuName, null);
              setIconPickerMenuName(null);
            }}
            onClose={() => setIconPickerMenuName(null)}
          />
        )}
        {input.menu_name && suggestions.length > 0 && (
          <div className="suggestions">
            {suggestions.map((template) => (
              <button type="button" key={template.id} onClick={() => onTemplate(template)}>
                {favoriteMenuNames(template).join(', ')}
              </button>
            ))}
          </div>
        )}
        {input.slot === 'snack' && (
          <div className="snack-storage">
            <span>보관위치</span>
            <StorageButtons
              label="보관위치"
              options={storageOptions}
              values={storageValues}
              onToggle={setSimpleStorage}
            />
          </div>
        )}
        <label>
          메모
          <input value={input.note} onChange={(event) => setInput({ ...input, note: event.target.value })} placeholder={input.slot === 'snack' ? '예: 포도는 길게 4등분해서 주기' : '예: 국은 냉동고 윗칸, 1분 데우기'} />
        </label>
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? '저장 중' : editing ? '수정' : '등록'}
        </button>
      </form>
    </section>
  );
}

/** 고른 보관 위치만 색이 들어온다. */
function StorageButtons({
  label,
  options,
  values,
  onToggle,
}: {
  label: string;
  options: typeof storageOptions;
  values: StorageTag[];
  onToggle: (value: StorageTag) => void;
}) {
  return (
    <div className="storage-buttons" role="group" aria-label={label}>
      {options.map((option) => {
        const isActive = values.includes(option.value);
        return (
          <button
            type="button"
            key={option.value}
            data-storage={option.value}
            className={isActive ? 'active' : ''}
            aria-pressed={isActive}
            onClick={() => onToggle(option.value)}
          >
            <UiIcon name={isActive ? `storage-${option.value}` : `storage-${option.value}-off`} size={28} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function TabButton({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: 'history' | 'star' | 'home' | 'family' | 'settings';
  onClick: () => void;
}) {
  return (
    <button
      className={active ? 'active' : ''}
      data-tab={icon}
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={label}
    >
      <UiIcon name={`nav-${icon}`} size={30} />
    </button>
  );
}

/** 메뉴를 그림과 이름으로 하나씩 이어서 보여준다. */
function MenuNames({ names, iconSize }: { names: string[]; iconSize: number }) {
  const menuIcon = useMenuIcon();
  return (
    <span className="menu-names">
      {names.map((name, index) => (
        <span className="menu-name" key={index}>
          <FoodIcon icon={menuIcon(name)} size={iconSize} />
          <span>{name}</span>
        </span>
      ))}
    </span>
  );
}

function StorageChips({ values }: { values: StorageTag[] }) {
  const selectedOptions = storageOptions.filter((option) => values.includes(option.value));
  if (selectedOptions.length === 0) return null;
  return (
    <span className="storage-chips" aria-label="보관 위치">
      {selectedOptions.map((option) => (
        <span className="storage-chip" data-storage={option.value} key={option.value}>
          <UiIcon name={`storage-${option.value}`} size={24} />
          {option.label}
        </span>
      ))}
    </span>
  );
}

function weekendClass(dateKey: string) {
  const day = new Date(`${dateKey}T00:00:00`).getDay();
  if (day === 6) return ' is-saturday';
  if (day === 0) return ' is-sunday';
  return '';
}

function EmptyNote({ text, icon }: { text: string; icon?: UiIconName }) {
  return (
    <div className="empty-note">
      {icon && <UiIcon name={icon} size={86} />}
      <span>{text}</span>
    </div>
  );
}

function InlineEmptyNote({ text, icon }: { text: string; icon?: UiIconName }) {
  return (
    <p className="inline-empty-note">
      {icon && <UiIcon name={icon} size={86} />}
      <span>{text}</span>
    </p>
  );
}

function formatMemoTime(value: string) {
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - targetDay.getTime()) / 86400000);
  const time = new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);

  if (diffDays === 0) return `오늘 ${time}`;
  if (diffDays === 1) return `어제 ${time}`;
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}

function toKoreanAuthError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : '';
  if (message.includes('Invalid login credentials')) return '이메일 또는 비밀번호가 올바르지 않아요.';
  if (message.includes('Email not confirmed')) return 'Supabase Confirm email이 켜져 있어요. MVP에서는 OFF로 설정해주세요.';
  if (message.includes('User already registered')) return '이미 가입된 이메일이에요.';
  if (message.includes('Password should be')) return '비밀번호가 너무 짧아요. 더 긴 비밀번호를 입력해주세요.';
  if (message.includes('profiles')) return `프로필 생성에 실패했어요. ${message}`;
  return message || fallback;
}

export default App;
