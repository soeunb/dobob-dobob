import { supabase } from './supabase';
import { FavoriteInput, FridgeMemo, FridgeMemoInput, Household, MealInput, MealMission, MealSlot, MemoReminder, MenuTemplate, Profile, Recipe, RecipeBookStatus } from '../types';

const storageFallback: string[] = [];
const prepFallback: string[] = [];

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase 환경변수가 설정되지 않았어요. VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY를 확인해주세요.');
  }
  return supabase;
}

function isMissingRelationError(error: { code?: string; message?: string }) {
  return (
    error.code === 'PGRST205' ||
    error.code === 'PGRST202' ||
    error.message?.includes('Could not find the table') ||
    error.message?.includes('schema cache')
  );
}

function arrayFromDb(value: unknown, legacyValue: unknown, fallback: string[]) {
  if (Array.isArray(value)) return value;
  if (typeof legacyValue === 'string' && legacyValue) return [legacyValue];
  return fallback;
}

function normalizeItemRow<T extends { storage_tags?: unknown; storage_tag?: unknown; prep_tags?: unknown; prep_tag?: unknown }>(item: T) {
  return {
    ...item,
    storage_tags: arrayFromDb(item.storage_tags, item.storage_tag, storageFallback),
    prep_tags: arrayFromDb(item.prep_tags, item.prep_tag, prepFallback),
  };
}

function normalizeInputItem(item: MealInput['items'][number], sortOrder: number) {
  return {
    name: item.name.trim(),
    location: item.location.trim(),
    storage_tags: item.storage_tags,
    prep: item.prep.trim(),
    prep_tags: item.prep_tags,
    amount: item.amount.trim(),
    sort_order: sortOrder,
  };
}

function hasPersistableItemContent(item: ReturnType<typeof normalizeInputItem>) {
  return Boolean(
    item.name ||
    item.location ||
    item.prep ||
    item.amount ||
    item.storage_tags.length > 0 ||
    item.prep_tags.length > 0,
  );
}

type ItemTable = 'meal_mission_items' | 'menu_template_items';
type SupabaseClientInstance = ReturnType<typeof requireSupabase>;

async function insertItems(client: SupabaseClientInstance, table: ItemTable, rows: { id: string }[]) {
  if (rows.length === 0) return;
  const { error } = await client.from(table).insert(rows);
  if (error) throw error;
}

/** 저장을 되돌릴 때 방금 넣은 항목만 지운다. 실패해도 다음 저장 때 정리된다. */
async function deleteItemsById(client: SupabaseClientInstance, table: ItemTable, rows: { id: string }[]) {
  if (rows.length === 0) return;
  const { error } = await client.from(table).delete().in('id', rows.map((row) => row.id));
  if (error) console.warn('[dobob items] rollback failed', { error, table });
}

/** 방금 넣은 항목만 남기고 옛 항목을 지운다. */
async function deleteOldItems(
  client: SupabaseClientInstance,
  table: ItemTable,
  parentKey: 'mission_id' | 'template_id',
  parentId: string,
  keep: { id: string }[],
) {
  let query = client.from(table).delete().eq(parentKey, parentId);
  if (keep.length > 0) query = query.not('id', 'in', `(${keep.map((row) => row.id).join(',')})`);
  const { error } = await query;
  if (error) throw error;
}

export async function getSession() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function signIn(email: string, password: string) {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUp(email: string, password: string, displayName: string) {
  const client = requireSupabase();
  console.info('[dobob auth] signUp:start', { email });
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: displayName,
      },
    },
  });
  if (error) {
    console.error('[dobob auth] signUp:error', error);
    throw error;
  }

  const user = data.user ?? data.session?.user ?? null;
  console.info('[dobob auth] signUp:response', {
    hasUser: Boolean(data.user),
    hasSession: Boolean(data.session),
    userId: user?.id,
  });

  if (data.session) {
    console.info('[dobob auth] signUp:ensureProfile:start');
    const profile = await ensureProfile(displayName);
    console.info('[dobob auth] signUp:ensureProfile:done', {
      hasProfile: Boolean(profile),
      profileId: profile?.id,
    });
  } else {
    console.error('[dobob auth] signUp:noSession', {
      message: 'Confirm email should be OFF. Supabase did not return a session after signup.',
      hasUser: Boolean(user),
      userId: user?.id,
    });
  }

  return {
    user,
    session: data.session,
  };
}

export async function ensureProfile(displayName: string) {
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) {
    console.error('[dobob auth] ensureProfile:getSession:error', sessionError);
    throw sessionError;
  }

  const userId = sessionData.session?.user.id;
  console.info('[dobob auth] ensureProfile:session', {
    hasSession: Boolean(sessionData.session),
    userId,
  });
  if (!userId) return null;

  const { data, error } = await client
    .from('profiles')
    .upsert(
      {
        id: userId,
        display_name: displayName,
      },
      { onConflict: 'id' },
    )
    .select()
    .maybeSingle();
  if (error) {
    console.error('[dobob auth] ensureProfile:upsert:error', error);
    throw error;
  }
  console.info('[dobob auth] ensureProfile:upsert:done', {
    hasProfile: Boolean(data),
    profileId: data?.id,
  });
  return data as Profile | null;
}

export async function signOut() {
  const client = requireSupabase();
  await client.auth.signOut();
}

/** 이 기기에서만 로그아웃한다. 계정이 이미 없어졌을 때 쓴다. */
export async function signOutLocally() {
  await requireSupabase().auth.signOut({ scope: 'local' });
}

export async function getCurrentProfile() {
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;

  const userId = sessionData.session?.user.id;
  console.info('[dobob auth] getCurrentProfile:session', {
    hasSession: Boolean(sessionData.session),
    userId,
  });
  if (!userId) return null;

  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.error('[dobob auth] getCurrentProfile:error', error);
    throw error;
  }
  console.info('[dobob auth] getCurrentProfile:result', {
    hasProfile: Boolean(data),
    profileId: data?.id,
  });
  if (!data) return null;
  const profile = data as Profile;
  if (!profile.display_name) {
    throw new Error('프로필 이름이 설정되지 않았어요.');
  }
  return profile;
}

export async function updateProfileDisplayName(displayName: string) {
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;

  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('로그인 정보를 확인할 수 없어요.');

  const { data, error } = await client
    .from('profiles')
    .update({ display_name: displayName })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Profile;
}

export async function updateProfileRecipeBookStatus(status: RecipeBookStatus) {
  const client = requireSupabase();
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;

  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('로그인 정보를 확인할 수 없어요.');

  const { data, error } = await client
    .from('profiles')
    .update({ recipe_book_status: status })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Profile;
}

export async function fetchProfiles(householdId: string) {
  const client = requireSupabase();
  const { data: members, error: memberError } = await client
    .from('household_members')
    .select('user_id')
    .eq('household_id', householdId)
    .order('created_at', { ascending: true });

  if (memberError) throw memberError;
  const userIds = (members || []).map((member) => member.user_id);
  if (userIds.length === 0) return [];

  const { data, error } = await client
    .from('profiles')
    .select('*')
    .in('id', userIds);
  if (error) throw error;

  return data as Profile[];
}

export async function fetchMyHouseholds() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('household_members')
    .select('household_id, role, households!inner(*)')
    .order('created_at', { ascending: true });

  if (error) throw error;

  return (data || []).map((row) => {
    const household = Array.isArray(row.households) ? row.households[0] : row.households;
    return {
      ...(household as Household),
      role: row.role as 'owner' | 'member',
    };
  });
}

export async function createHousehold(name: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_household_with_owner', {
    household_name: name,
  });

  if (error) throw error;
  return data as Household;
}

/** 혼자 남은 집이라 나가면 기록이 모두 지워진다. 한 번 더 확인해야 한다. */
export class LastMemberError extends Error {}

function toMembershipError(error: { code?: string; message?: string }) {
  if (error.message?.includes('LAST_MEMBER')) return new LastMemberError();
  // 함수를 추가하는 SQL을 아직 실행하지 않은 경우
  if (error.code === 'PGRST202') return new Error('아직 준비 중인 기능이에요.');
  return error;
}

export async function leaveHousehold(householdId: string, deleteIfLast: boolean) {
  const { error } = await requireSupabase().rpc('leave_household', {
    target_household_id: householdId,
    delete_if_last: deleteIfLast,
  });
  if (error) throw toMembershipError(error);
}

export async function deleteMyAccount(deleteIfLast: boolean) {
  const { error } = await requireSupabase().rpc('delete_my_account', { delete_if_last: deleteIfLast });
  if (error) throw toMembershipError(error);
}

export async function joinHousehold(inviteCode: string) {
  const client = requireSupabase();
  const { data, error } = await client.rpc('join_household_by_code', {
    code: inviteCode,
  });

  if (error) throw error;
  return data as Household;
}

export async function updateHouseholdName(householdId: string, name: string) {
  const client = requireSupabase();
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('우리집 이름을 입력해주세요.');
  }

  const { data, error } = await client.rpc('update_household_name', {
    target_household_id: householdId,
    household_name: trimmedName,
  });

  if (error) throw error;
  return data as Household;
}

export async function fetchMeals(
  householdId: string,
  { limit = 30, from, to }: { limit?: number; from?: string; to?: string } = {},
) {
  const client = requireSupabase();
  let query = client
    .from('meal_missions')
    .select('*')
    .eq('household_id', householdId);
  if (from) query = query.gte('meal_date', from);
  if (to) query = query.lte('meal_date', to);

  const { data: mealRows, error } = await query
    .order('meal_date', { ascending: false })
    .order('slot', { ascending: true })
    .limit(limit);

  if (error) {
    console.error('[dobob meal] fetch missions failed', { error, householdId });
    throw error;
  }

  const missionIds = (mealRows || []).map((meal) => meal.id);
  if (missionIds.length === 0) return [];

  const { data: itemRows, error: itemError } = await client
    .from('meal_mission_items')
    .select('*')
    .in('mission_id', missionIds)
    .order('sort_order', { ascending: true });

  if (itemError) {
    console.error('[dobob meal] fetch items failed', { error: itemError, householdId, missionIds });
    if (isMissingRelationError(itemError)) {
      console.warn('[dobob meal] meal_mission_items table is missing. Returning missions with empty items until schema.sql is applied.');
      return (mealRows || []).map((meal) => ({
        ...meal,
        items: [],
      })) as MealMission[];
    }
    throw itemError;
  }

  return (mealRows || []).map((meal) => ({
    ...meal,
    items: (itemRows || []).filter((item) => item.mission_id === meal.id).map(normalizeItemRow),
  })) as MealMission[];
}

export async function upsertMeal(householdId: string, input: MealInput, authorId: string, existingId?: string) {
  const client = requireSupabase();
  const { items, ...missionInput } = input;
  const payload = existingId
    ? { ...missionInput, id: existingId, household_id: householdId, author_id: authorId }
    : { ...missionInput, household_id: householdId, author_id: authorId };

  console.info('[dobob meal] upsert:start', {
    householdId,
    authorId,
    existingId,
    payload,
    itemCount: items.length,
  });
  const toItemRows = (missionId: string) => items
    .map((item, index) => ({ id: crypto.randomUUID(), mission_id: missionId, ...normalizeInputItem(item, index) }))
    .filter(hasPersistableItemContent)
    .filter((item) => item.name);

  // 새 항목을 먼저 넣고, 모두 성공한 뒤에 옛 항목을 지운다. 중간에 끊겨도 있던 메뉴는 사라지지 않는다.
  let mission: MealMission;
  let savedItems: ReturnType<typeof toItemRows>;
  if (existingId) {
    savedItems = toItemRows(existingId);
    await insertItems(client, 'meal_mission_items', savedItems);
    const { data, error } = await client
      .from('meal_missions')
      .update(payload)
      .eq('id', existingId)
      .select()
      .single();
    if (error) {
      await deleteItemsById(client, 'meal_mission_items', savedItems);
      throw error;
    }
    mission = data as MealMission;
    await deleteOldItems(client, 'meal_mission_items', 'mission_id', existingId, savedItems);
  } else {
    const { data, error } = await client
      .from('meal_missions')
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    mission = data as MealMission;
    savedItems = toItemRows(mission.id);
    try {
      await insertItems(client, 'meal_mission_items', savedItems);
    } catch (itemsError) {
      // 메뉴 없이 제목만 남은 식사를 치운다. 다시 저장하면 새로 만들어진다.
      const { error: cleanupError } = await client.from('meal_missions').delete().eq('id', mission.id);
      if (cleanupError) console.warn('[dobob meal] cleanup failed', { error: cleanupError, missionId: mission.id });
      throw itemsError;
    }
  }

  console.info('[dobob meal] upsert:done', { missionId: mission.id, itemCount: savedItems.length });
  return { ...mission, items: savedItems } as MealMission;
}

export async function deleteMeal(mealId: string) {
  const client = requireSupabase();
  const { error } = await client.from('meal_missions').delete().eq('id', mealId);
  if (error) throw error;
}

export async function toggleFed(meal: MealMission) {
  const client = requireSupabase();
  const isFed = !meal.is_fed;
  const fedAt = isFed ? new Date().toISOString() : null;

  const { error } = await client
    .from('meal_missions')
    .update({ is_fed: isFed, fed_at: fedAt })
    .eq('id', meal.id);
  if (error) throw error;
}

export async function fetchMemos(householdId: string, offset = 0, limit = 6) {
  const client = requireSupabase();
  const { data, error, count } = await client
    .from('fridge_memos')
    .select('*', { count: 'exact' })
    .eq('household_id', householdId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return {
    memos: data as FridgeMemo[],
    hasMore: typeof count === 'number' ? offset + limit < count : (data || []).length === limit,
  };
}

export async function fetchMemoReminders(householdId: string) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('memo_reminders')
    .select('*')
    .eq('household_id', householdId)
    .eq('status', 'pending')
    .order('remind_at', { ascending: true });

  if (error) throw error;
  return (data || []) as MemoReminder[];
}

export async function upsertMemo(householdId: string, input: FridgeMemoInput, authorId: string, existingId?: string) {
  const client = requireSupabase();
  const memoId = existingId || crypto.randomUUID();
  const payload: {
    id: string;
    household_id: string;
    text: string;
    author_id: string;
  } = {
    id: memoId,
    household_id: householdId,
    text: input.text,
    author_id: authorId,
  };

  const { error } = await client
    .from('fridge_memos')
    .upsert(payload);
  if (error) throw error;

  return {
    ...payload,
    created_at: new Date().toISOString(),
  } as FridgeMemo;
}

export async function scheduleMemoReminder(input: {
  memoId: string;
  householdId: string;
  senderId: string;
  remindAt: string;
}) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('memo_reminders')
    .insert({
      memo_id: input.memoId,
      household_id: input.householdId,
      sender_id: input.senderId,
      remind_at: input.remindAt,
      status: 'pending',
    })
    .select('id')
    .single();
  if (error) throw error;

  // 시간을 바꾼 경우, 새 예약이 저장된 뒤에 예전 예약을 지운다.
  const { error: deleteError } = await client
    .from('memo_reminders')
    .delete()
    .eq('memo_id', input.memoId)
    .eq('status', 'pending')
    .neq('id', data.id);
  if (deleteError) throw deleteError;
}

export async function cancelMemoReminder(memoId: string) {
  const { error } = await requireSupabase()
    .from('memo_reminders')
    .delete()
    .eq('memo_id', memoId)
    .eq('status', 'pending');
  if (error) throw error;
}

/** 알림을 켠 멤버의 id. 확인할 수 없으면 null을 돌려준다. */
export async function fetchPushReadyUserIds(householdId: string): Promise<string[] | null> {
  const { data, error } = await requireSupabase()
    .rpc('household_push_ready', { target_household_id: householdId });
  if (error) return null;
  return (data || []) as string[];
}

export async function deleteMemo(memoId: string) {
  const client = requireSupabase();
  const { error } = await client.from('fridge_memos').delete().eq('id', memoId);
  if (error) throw error;
}

export async function deleteMemos(memoIds: string[]) {
  if (memoIds.length === 0) return;
  const client = requireSupabase();
  const { error } = await client.from('fridge_memos').delete().in('id', memoIds);
  if (error) throw error;
}

export async function fetchTemplates(householdId: string) {
  const client = requireSupabase();
  const { data: templateRows, error } = await client
    .from('menu_templates')
    .select('*')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[dobob template] fetch failed', { error, householdId });
    throw error;
  }

  const templateIds = (templateRows || []).map((template) => template.id);
  let itemRows: Array<Record<string, unknown>> = [];
  if (templateIds.length > 0) {
    const { data: items, error: itemError } = await client
      .from('menu_template_items')
      .select('*')
      .in('template_id', templateIds)
      .order('sort_order', { ascending: true });

    if (itemError) {
      if (isMissingRelationError(itemError)) {
        console.warn('[dobob template] menu_template_items table is missing. Run the latest schema.sql.', {
          error: itemError,
          householdId,
        });
      } else {
        console.error('[dobob template] fetch items failed', { error: itemError, householdId });
        throw itemError;
      }
    } else {
      itemRows = (items || []) as Array<Record<string, unknown>>;
    }
  }

  return (templateRows || []).map((template) => ({
    ...template,
    storage_tags: arrayFromDb(template.storage_tags, undefined, storageFallback),
    items: itemRows
      .filter((item) => item.template_id === template.id)
      .map(normalizeItemRow),
  })) as MenuTemplate[];
}

export async function fetchRecipes(householdId: string) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('recipes')
    .select('*')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingRelationError(error)) {
      console.warn('[dobob recipe] recipes table is missing. Run the latest schema.sql.', { error, householdId });
      return [];
    }
    console.error('[dobob recipe] fetch failed', { error, householdId });
    throw error;
  }

  return (data || []) as Recipe[];
}

export async function saveTemplate(householdId: string, input: FavoriteInput, authorId: string, existingId?: string) {
  const client = requireSupabase();
  const templateInput = {
    menu_name: input.menu_name.trim(),
    note: input.note.trim(),
    storage_tags: Array.from(new Set(input.items.flatMap((item) => item.storage_tags))),
  };
  console.info('[dobob template] save:start', {
    householdId,
    authorId,
    existingId,
    menuName: templateInput.menu_name,
  });
  const templatePayload = { ...templateInput, household_id: householdId, author_id: authorId };
  let result = existingId
    ? await client
      .from('menu_templates')
      .update(templatePayload)
      .eq('id', existingId)
      .select()
      .single()
    : await client
      .from('menu_templates')
      .insert(templatePayload)
      .select()
      .single();
  if (result.error && String(result.error.message || '').includes('storage_tags')) {
    const { storage_tags: _storageTags, ...fallbackPayload } = templatePayload;
    console.warn('[dobob template] storage_tags column missing, retrying without it', {
      error: result.error,
      menuName: templateInput.menu_name,
    });
    result = existingId
      ? await client
        .from('menu_templates')
        .update(fallbackPayload)
        .eq('id', existingId)
        .select()
        .single()
      : await client
        .from('menu_templates')
        .insert(fallbackPayload)
        .select()
        .single();
  }
  const { data, error } = result;
  if (error) {
    console.error('[dobob template] save:template failed', { error, templateInput });
    throw error;
  }

  const template = data as MenuTemplate;
  const normalizedItems = input.items
    .map(normalizeInputItem)
    .filter(hasPersistableItemContent)
    .filter((item) => item.name);

  let savedItems = normalizedItems.map((item) => ({
    id: crypto.randomUUID(),
    template_id: template.id,
    ...item,
  }));
  try {
    await insertItems(client, 'menu_template_items', savedItems);
    await deleteOldItems(client, 'menu_template_items', 'template_id', template.id, savedItems);
  } catch (itemsError) {
    if (!isMissingRelationError(itemsError as { code?: string; message?: string })) {
      console.error('[dobob template] save items failed', { error: itemsError, templateId: template.id });
      if (!existingId) await client.from('menu_templates').delete().eq('id', template.id);
      throw itemsError;
    }
    console.warn('[dobob template] menu_template_items table is missing, skipping items', { templateId: template.id });
    savedItems = [];
  }

  console.info('[dobob template] save:done', {
    templateId: template.id,
  });
  return { ...template, storage_tags: templateInput.storage_tags, items: savedItems } as MenuTemplate;
}

export async function deleteTemplate(templateId: string) {
  const client = requireSupabase();
  const { error } = await client.from('menu_templates').delete().eq('id', templateId);
  if (error) throw error;
}

export async function deleteTemplates(templateIds: string[]) {
  if (templateIds.length === 0) return;
  const client = requireSupabase();
  const { error } = await client.from('menu_templates').delete().in('id', templateIds);
  if (error) throw error;
}

export const slotLabel: Record<MealSlot, string> = {
  breakfast: '아침',
  lunch: '점심',
  snack: '간식',
  dinner: '저녁',
};

/** 직접 고른 메뉴 그림. menu_icons 테이블이 아직 없으면 null을 돌려준다. */
export async function fetchMenuIcons(householdId: string): Promise<Record<string, string> | null> {
  const { data, error } = await requireSupabase()
    .from('menu_icons')
    .select('menu_name, icon')
    .eq('household_id', householdId);

  if (error) {
    if (isMissingRelationError(error)) return null;
    throw error;
  }
  return Object.fromEntries((data || []).map((row) => [row.menu_name, row.icon]));
}

export async function saveMenuIcon(householdId: string, menuName: string, icon: string) {
  const { error } = await requireSupabase()
    .from('menu_icons')
    .upsert({ household_id: householdId, menu_name: menuName, icon }, { onConflict: 'household_id,menu_name' });
  if (error) throw error;
}

export async function deleteMenuIcon(householdId: string, menuName: string) {
  const { error } = await requireSupabase()
    .from('menu_icons')
    .delete()
    .eq('household_id', householdId)
    .eq('menu_name', menuName);
  if (error) throw error;
}
