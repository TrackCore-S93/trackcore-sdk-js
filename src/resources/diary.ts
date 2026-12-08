import { decodeCard, decodeCardList, decodeCopyResult, decodeDailyNutrition, decodeDeletionReceipt, decodeDiaryMeal, decodeDiaryMeals, decodeDiaryRange, decodeGoal, decodeLoggedFood, decodeOwnFoodPage, decodeOwnFoodSearchResults, decodeReorderResult } from "../decode.js";
import { Decimal } from "../decimal.js";
import type { HasTransport } from "./foods";
import { decimalOrNull } from "./profile.js";
import type {
  Card,
  CookingMethod,
  DailyNutrition,
  Goal,
  DiaryMeals,
  DiaryRange,
  CardList,
  LoggedFood,
  OwnFoodSearchResults,
  OwnFoodPage,
  DiaryMeal,
  DeletionReceipt,
  ReorderResult,
  CopyResult,
} from "../models";

/**
 * The diary: one end user's food log.
 *
 * # Every call here needs an end user
 *
 * These routes read and write one person's personal data, so the gateway
 * requires either a **secret key plus `X-External-Id`** (a customer's own
 * backend) or a **publishable key plus a session token** (their app, on a
 * device). Both are set on the client — `setUser` for the first, `setSession`
 * for the second — rather than passed per call, because an entry logged
 * against the wrong end user is not an error anybody notices.
 *
 * Calling one of these with neither is a `403 user_scope_violation` from the
 * server, not a client-side throw: the SDK does not try to guess which of the
 * two credential shapes the caller meant to use.
 *
 * # Dates are the end user's local dates
 *
 * `date`, `from` and `to` are `YYYY-MM-DD` in the end user's own timezone, and
 * the server matches them against the local date recorded when each entry was
 * logged. A 23:50 entry in Europe/London belongs to that London day whatever
 * the UTC date was (DM-D5). Passing a `Date` and letting it stringify through
 * UTC is the mistake this parameter shape exists to make awkward.
 */

export interface DayParams {
  /** `YYYY-MM-DD` in the end user's timezone. */
  readonly date: string;
  /** IANA zone, e.g. `Europe/London`. Only decides what an empty day reports. */
  readonly timezone?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface RangeParams {
  readonly from: string;
  readonly to: string;
  readonly timezone?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `GET /v1/diary/day` — one local day's consumed totals.
 *
 * A day with nothing logged is a `200` with every nutrient explicitly zero,
 * never a `404`: zero consumption is a fact about the day (DM-D4).
 *
 * Read `partial_sum` before presenting a total as complete. It is `true` when a
 * nutrient in the total had a contributing food that reported `null`, or that
 * does not model it at all — a magnesium total over two foods out of five is
 * not a magnesium total.
 */
export async function getDiaryDay(client: HasTransport, params: DayParams): Promise<DailyNutrition> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/day",
    query: { date: params.date, timezone: params.timezone },
    signal: params.signal,
  });
  return decodeDailyNutrition(response.body);
}

/**
 * `GET /v1/diary/meals` — the day's meals, their foods and their own totals.
 *
 * The foods here carry no `food_snapshot`: a list of six foods does not need
 * six copies of a food. Each entry has the denormalised name, brand and serving
 * description, plus `food_id` to fetch the rest with.
 */
export async function getDiaryMeals(client: HasTransport, params: DayParams): Promise<DiaryMeals> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/meals",
    query: { date: params.date, timezone: params.timezone },
    signal: params.signal,
  });
  return decodeDiaryMeals(response.body);
}

/**
 * `GET /v1/diary/range` — one total per local day, inclusive at both ends.
 *
 * Days with nothing logged are present with zero totals, so a chart's gaps are
 * zeroes rather than missing points. The span is capped at 366 days.
 */
export async function getDiaryRange(client: HasTransport, params: RangeParams): Promise<DiaryRange> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/range",
    query: { from: params.from, to: params.to, timezone: params.timezone },
    signal: params.signal,
  });
  return decodeDiaryRange(response.body);
}

export interface LogFoodParams {
  /**
   * Not needed: the end user is the one set on the client with `setUser` or
   * `setSession`. Accepted for compatibility; if given it must match.
   */
  readonly externalId?: string | undefined;
  readonly foodId: string;
  readonly selectedServingId: string;
  /**
   * How many of the serving the end user ate. **Not** the serving's own
   * `base_quantity`, which is how many the serving's nutrition describes —
   * merging the two is how `grounds` arrived at silent zero nutrition (P-004).
   * At most 10000; more is refused with the reason `quantity_too_large`.
   */
  readonly consumedQuantity: number | string | Decimal;
  /** RFC 3339, when the food was eaten. Omitted means now. From 1900 to one year from today, as `localDate` is. */
  readonly eatenAt?: string | undefined;
  /** `YYYY-MM-DD` in `timezone`. Omitted is derived from `eatenAt`. */
  readonly localDate?: string | undefined;
  readonly timezone: string;
  readonly mealName?: string | undefined;
  readonly mealId?: string | undefined;
  readonly source?: string | undefined;
  /**
   * How the food was cooked, when the app asked: one of the six answers.
   * Omitted stores nothing. The same value `nlp.searchText` was steered by.
   */
  readonly cookingMethod?: CookingMethod | undefined;
  /** Replaying with the same key returns the original entry, creating none. */
  readonly idempotencyKey?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `POST /v1/diary/entries` — log a food, taking a full snapshot of it.
 *
 * The entry stores a complete copy of the food including every serving, so a
 * later change by the provider never rewrites history (P-002), and a portion
 * edit resolves from that copy with no further call.
 */
export async function logFood(client: HasTransport, params: LogFoodParams): Promise<LoggedFood> {
  const response = await client.transport.request({
    method: "POST",
    path: "/v1/diary/entries",
    body: {
      ...(params.externalId === undefined ? {} : { external_id: params.externalId }),
      food_id: params.foodId,
      selected_serving_id: params.selectedServingId,
      consumed_quantity: params.consumedQuantity,
      eaten_at: params.eatenAt,
      local_date: params.localDate,
      timezone: params.timezone,
      meal_name: params.mealName,
      meal_id: params.mealId,
      source: params.source,
      cooking_method: params.cookingMethod,
    },
    idempotencyKey: params.idempotencyKey,
    signal: params.signal,
  });
  return decodeLoggedFood(response.body);
}

export interface EditPortionParams {
  readonly entryId: string;
  readonly consumedQuantity?: number | string | Decimal | undefined;
  readonly selectedServingId?: string | undefined;
  /**
   * A new answer to how the food was cooked, or `null` to clear the stored
   * one. Omitted leaves it alone: a quantity-only edit never changes it.
   */
  readonly cookingMethod?: CookingMethod | null | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `PATCH /v1/diary/entries/{id}` — change the portion.
 *
 * Resolved entirely from the stored snapshot: no provider call, no refetch of
 * the food, and the original snapshot is preserved (DM-L2, DM-L4).
 */
export async function editPortion(client: HasTransport, params: EditPortionParams): Promise<LoggedFood> {
  const response = await client.transport.request({
    method: "PATCH",
    path: `/v1/diary/entries/${encodeURIComponent(params.entryId)}`,
    body: {
      consumed_quantity: params.consumedQuantity,
      selected_serving_id: params.selectedServingId,
      ...(params.cookingMethod === undefined ? {} : { cooking_method: params.cookingMethod }),
    },
    signal: params.signal,
  });
  return decodeLoggedFood(response.body);
}

/** `DELETE /v1/diary/entries/{id}` — remove one logged food. */
export async function deleteEntry(
  client: HasTransport,
  entryId: string,
  options?: { readonly signal?: AbortSignal | undefined },
): Promise<DeletionReceipt> {
  const response = await client.transport.request({
    method: "DELETE",
    path: `/v1/diary/entries/${encodeURIComponent(entryId)}`,
    signal: options?.signal,
  });
  return decodeDeletionReceipt(response.body);
}

/**
 * `POST /v1/diary/entries/reorder` — set the display order within one meal.
 *
 * The entries named come first, in the order sent. Any entry of the meal left
 * out follows them in the order it already had, so a partial list is fine and
 * no two entries are left claiming one position. The result's `entry_ids` is
 * the whole meal in its final order.
 */
export async function reorderEntries(
  client: HasTransport,
  params: { readonly mealId: string; readonly entryIds: readonly string[]; readonly signal?: AbortSignal | undefined },
): Promise<ReorderResult> {
  const response = await client.transport.request({
    method: "POST",
    path: "/v1/diary/entries/reorder",
    body: { meal_id: params.mealId, entry_ids: params.entryIds },
    signal: params.signal,
  });
  return decodeReorderResult(response.body);
}

export interface CreateMealParams {
  readonly mealName: string;
  /** RFC 3339, when the meal was eaten. Omitted means now. */
  readonly eatenAt?: string | undefined;
  /** `YYYY-MM-DD` in `timezone`. Omitted is derived from `eatenAt`. */
  readonly localDate?: string | undefined;
  readonly timezone: string;
  readonly flags?: {
    readonly eaten?: boolean;
    readonly custom?: boolean;
    readonly treat?: boolean;
    readonly social?: boolean;
  };
  readonly signal?: AbortSignal | undefined;
}

/**
 * `POST /v1/diary/meals` — create a meal.
 *
 * **Creating a meal in a minute that already has one merges into it** and comes
 * back `200` with `merged: true`, rather than `409` (DM-M1). A meal's identity
 * is its minute, and the minute was already taken by the thing you asked for.
 * A new meal is `201`.
 */
export async function createMeal(client: HasTransport, params: CreateMealParams): Promise<DiaryMeal> {
  const response = await client.transport.request({
    method: "POST",
    path: "/v1/diary/meals",
    body: {
      meal_name: params.mealName,
      eaten_at: params.eatenAt,
      local_date: params.localDate,
      timezone: params.timezone,
      flags: params.flags,
    },
    signal: params.signal,
  });
  return decodeDiaryMeal(response.body);
}

export interface EditMealParams {
  readonly mealId: string;
  readonly mealName?: string | undefined;
  /** Re-timing needs all three of eatenAt, localDate and timezone together. */
  readonly eatenAt?: string | undefined;
  readonly localDate?: string | undefined;
  readonly timezone?: string | undefined;
  readonly flags?: Readonly<Record<string, boolean>> | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `PATCH /v1/diary/meals/{id}` — rename, re-time or re-flag a meal.
 *
 * Re-timing moves the meal **and the entries inside it**: each is shifted by
 * the same difference and takes the meal's new `localDate` and `timezone`, so
 * a meal moved across midnight takes its foods to the new day. Renaming or
 * re-flagging touches no entry.
 */
export async function editMeal(client: HasTransport, params: EditMealParams): Promise<DiaryMeal> {
  const response = await client.transport.request({
    method: "PATCH",
    path: `/v1/diary/meals/${encodeURIComponent(params.mealId)}`,
    body: {
      meal_name: params.mealName,
      eaten_at: params.eatenAt,
      local_date: params.localDate,
      timezone: params.timezone,
      flags: params.flags,
    },
    signal: params.signal,
  });
  return decodeDiaryMeal(response.body);
}

/** `DELETE /v1/diary/meals/{id}` — remove a meal and the entries in it. */
export async function deleteMeal(
  client: HasTransport,
  mealId: string,
  options?: { readonly signal?: AbortSignal | undefined },
): Promise<DeletionReceipt> {
  const response = await client.transport.request({
    method: "DELETE",
    path: `/v1/diary/meals/${encodeURIComponent(mealId)}`,
    signal: options?.signal,
  });
  return decodeDeletionReceipt(response.body);
}

export interface CopyParams {
  /** The days to copy onto, each from 1900-01-01 to one year from today. The day copied from is refused. */
  readonly targetDates: readonly string[];
  readonly timezone?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `POST /v1/diary/meals/{id}/copy` — copy a meal onto other local days.
 *
 * The copies keep the **original's** snapshot, so copying last Tuesday's
 * breakfast gives last Tuesday's food rather than today's version of it. Not
 * idempotent unless you pass an `Idempotency-Key`: copying twice gives the food
 * twice, which is what asking twice means.
 */
export async function copyMeal(
  client: HasTransport,
  mealId: string,
  params: CopyParams & { readonly idempotencyKey?: string | undefined },
): Promise<CopyResult> {
  const response = await client.transport.request({
    method: "POST",
    path: `/v1/diary/meals/${encodeURIComponent(mealId)}/copy`,
    body: { target_dates: params.targetDates, timezone: params.timezone },
    idempotencyKey: params.idempotencyKey,
    signal: params.signal,
  });
  return decodeCopyResult(response.body);
}

/** `POST /v1/diary/day/copy` — copy a whole local day onto others. */
export async function copyDay(
  client: HasTransport,
  params: CopyParams & { readonly localDate: string; readonly idempotencyKey?: string | undefined },
): Promise<CopyResult> {
  const response = await client.transport.request({
    method: "POST",
    path: "/v1/diary/day/copy",
    body: {
      local_date: params.localDate,
      target_dates: params.targetDates,
      timezone: params.timezone,
    },
    idempotencyKey: params.idempotencyKey,
    signal: params.signal,
  });
  return decodeCopyResult(response.body);
}

/**
 * `DELETE /v1/diary/day` — remove everything on one local day.
 *
 * Clearing an already-empty day is a `200` with `entries_removed: 0`, not a
 * `404`: the end state you asked for is the state it is in.
 */
export async function clearDay(
  client: HasTransport,
  params: { readonly date: string; readonly signal?: AbortSignal | undefined },
): Promise<DeletionReceipt> {
  const response = await client.transport.request({
    method: "DELETE",
    path: "/v1/diary/day",
    query: { date: params.date },
    signal: params.signal,
  });
  return decodeDeletionReceipt(response.body);
}

/**
 * `GET /v1/diary/favourites` — the end user's starred foods.
 *
 * Each card carries enough to render a row without a second request: name,
 * brand, default serving and that serving's nutrition (DM-FR1). The card is a
 * copy for *rendering* and may be stale — `card_refreshed_at` says how stale.
 * Logging from a favourite refetches the food, so a stale card can never put
 * stale nutrition into a diary (DM-FR2).
 */
export async function listFavourites(
  client: HasTransport,
  options?: { readonly limit?: number | undefined; readonly signal?: AbortSignal | undefined },
): Promise<CardList> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/favourites",
    query: { limit: options?.limit },
    signal: options?.signal,
  });
  return decodeCardList(response.body);
}

/**
 * `POST /v1/diary/favourites/{food_id}` — star a food. Starring twice is fine.
 *
 * Returns the card as it was taken: enough to render a row (DM-FR1), with
 * `favourited_at` and `card_refreshed_at`.
 */
export async function addFavourite(
  client: HasTransport,
  foodId: string,
  options?: { readonly signal?: AbortSignal | undefined },
): Promise<Card> {
  const response = await client.transport.request({
    method: "POST",
    path: `/v1/diary/favourites/${encodeURIComponent(foodId)}`,
    signal: options?.signal,
  });
  return decodeCard(response.body);
}

/** `DELETE /v1/diary/favourites/{food_id}` — unstar a food. */
export async function removeFavourite(
  client: HasTransport,
  foodId: string,
  options?: { readonly signal?: AbortSignal | undefined },
): Promise<DeletionReceipt> {
  const response = await client.transport.request({
    method: "DELETE",
    path: `/v1/diary/favourites/${encodeURIComponent(foodId)}`,
    signal: options?.signal,
  });
  return decodeDeletionReceipt(response.body);
}

/**
 * `GET /v1/diary/recents` — the foods this end user logged most recently.
 *
 * Written by logging, not by a call of your own: there is no "add a recent".
 * De-duplicated by food with a `use_count`, ordered by last use, capped at 50
 * with the least recently used evicted (DM-FR3).
 */
export async function listRecents(
  client: HasTransport,
  options?: { readonly limit?: number | undefined; readonly signal?: AbortSignal | undefined },
): Promise<CardList> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/recents",
    query: { limit: options?.limit },
    signal: options?.signal,
  });
  return decodeCardList(response.body);
}

/**
 * `GET /v1/diary/foods/search` — search the end user's **own** foods.
 *
 * Deliberately not the provider search. Someone looking for their own "Mum's
 * lasagne" does not want two hundred lasagnes from the provider, and someone
 * searching the provider does not want their own drafts interleaved.
 *
 * Shorter than two characters is `400 query_too_short`.
 */
export async function searchOwnFoods(
  client: HasTransport,
  params: { readonly q: string; readonly limit?: number | undefined; readonly signal?: AbortSignal | undefined },
): Promise<OwnFoodSearchResults> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/foods/search",
    query: { q: params.q, limit: params.limit },
    signal: params.signal,
  });
  return decodeOwnFoodSearchResults(response.body);
}

export interface ListOwnFoodsParams {
  /** How many foods one page holds: 1 to 50. The server's default is 10. */
  readonly limit?: number | undefined;
  /** The `next_cursor` of the page before. Leave it out for the first page. */
  readonly cursor?: string | undefined;
  /** Narrows the list to one kind. Left out, both are listed. */
  readonly type?: "custom_food" | "recipe" | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `GET /v1/diary/foods` — every food the end user made, newest first.
 *
 * No search term, so this is the list a "My foods" screen shows before anybody
 * has typed anything. Custom foods and recipes together.
 *
 * **Each food is whole**: the same `Food` that `foods.get` returns, with its
 * servings, nutrition and `measurements`. A row needs no second read.
 *
 * Page with the cursor: pass a page's `next_cursor` back as `cursor`. It is
 * `null` on the last page. A food created or deleted between two pages neither
 * repeats a row nor skips one.
 */
export async function listOwnFoods(
  client: HasTransport,
  params: ListOwnFoodsParams = {},
): Promise<OwnFoodPage> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/foods",
    query: { limit: params.limit, cursor: params.cursor, type: params.type },
    signal: params.signal,
  });
  return decodeOwnFoodPage(response.body);
}

// ---------------------------------------------------------------------------
// Goals (0019): the daily targets the customer's app sets
// ---------------------------------------------------------------------------

export interface SetGoalParams {
  /**
   * The nutrient targets in the wire form: `{ energy: { value: 2200, unit:
   * "kcal" }, protein: { value: 120, unit: "g" } }`. Every key must be a
   * catalogue nutrient and every value a JSON number. Replaced as a set when
   * given; omitted keeps the targets in force; `null` clears them. A plan's
   * `targets` from `nutrition.plan()` goes here unchanged.
   */
  readonly targets?:
    | Readonly<Record<string, { readonly value: number | string | Decimal; readonly unit?: string }>>
    | null
    | undefined;
  /** IANA zone. Decides which local day "from today forward" means. Required. */
  readonly timezone: string;
  /**
   * Where the numbers came from: a plan's `plan_version`, for instance.
   * Omitted or `null` is recorded as `user_customised`.
   */
  readonly formulaVersion?: string | null | undefined;
  /** What the numbers were computed from: a plan's `inputs`, for instance. */
  readonly inputs?: object | null | undefined;
  /**
   * The day's calorie target in kcal, a shorthand for `targets.energy`. Set,
   * it wins over `targets.energy` in the same call; omitted keeps the one in
   * force; `null` clears it. At most 100000, here and as `targets.energy`.
   */
  readonly calories?: number | string | null | undefined;
  /** The day's water target in millilitres. Omitted keeps the one in force; `null` clears it. */
  readonly waterMl?: number | null | undefined;
  /** The day's step target. Omitted keeps the one in force; `null` clears it. */
  readonly steps?: number | null | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface GoalParams {
  /** `YYYY-MM-DD`. Omitted means today in `timezone`, which is then required. */
  readonly date?: string | undefined;
  readonly timezone?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * `PUT /v1/diary/goal` — set the end user's daily targets.
 *
 * **You pass the values.** TrackCore computes no calorie or macro target from
 * a profile; it stores, versions and serves what your app sets. **A patch**:
 * `setGoal({ waterMl: 2000, timezone })` changes the water goal and nothing
 * else; a field left out is kept, `null` clears it. `targets` is replaced as
 * a set when given. The effective date is today in `timezone`, computed by
 * the server, and nothing can back-date a goal, so a past day's report never
 * changes (DM-D1).
 */
export async function setGoal(client: HasTransport, params: SetGoalParams): Promise<Goal> {
  const body: Record<string, unknown> = { timezone: params.timezone };
  if (params.targets === null) {
    body["targets"] = null;
  } else if (params.targets !== undefined) {
    const targets: Record<string, unknown> = {};
    for (const [code, target] of Object.entries(params.targets)) {
      const value = target.value instanceof Decimal ? target.value : decimalOrNull(target.value);
      targets[code] = { value, unit: target.unit };
    }
    body["targets"] = targets;
  }
  if (params.formulaVersion !== undefined && params.formulaVersion !== null) {
    body["formula_version"] = params.formulaVersion;
  }
  if (params.inputs !== undefined) body["inputs"] = params.inputs;
  if (params.calories !== undefined) body["calories"] = params.calories === null ? null : decimalOrNull(params.calories);
  if (params.waterMl !== undefined) body["water_ml"] = params.waterMl;
  if (params.steps !== undefined) body["steps"] = params.steps;
  const response = await client.transport.request({
    method: "PUT",
    path: "/v1/diary/goal",
    body,
    signal: params.signal,
  });
  return decodeGoal(response.body);
}

/**
 * `GET /v1/diary/goal` — the goal as it stood on a local date.
 *
 * A day before the end user ever set one is a `404 resource_not_found`
 * (`ResourceError`): the caller asked for a goal and there is none. `day`
 * reports the same situation as `goal_snapshot: null` with a reason, because
 * there it is a fact about the day.
 */
export async function getGoal(client: HasTransport, params: GoalParams = {}): Promise<Goal> {
  const response = await client.transport.request({
    method: "GET",
    path: "/v1/diary/goal",
    query: { date: params.date, timezone: params.timezone },
    signal: params.signal,
  });
  return decodeGoal(response.body);
}
