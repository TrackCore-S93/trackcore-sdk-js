/**
 * TrackCore Web / JavaScript SDK — the public surface.
 *
 * **Server capabilities only** (D-015). There is no device health-store
 * sync, no voice and no camera in this SDK: not as a method that
 * throws, not as a type, not as a `TODO`. Those are device capabilities and
 * live in the Flutter and React Native SDKs. A developer should learn the gap
 * from autocomplete and the docs, never from a runtime error (SDK-W1, D-004).
 *
 * The health **routes** (`/v1/health/*`) are server capabilities and are here
 * as `healthData`: they take values the app already holds and never read a
 * device. `test/surface.test.ts` enforces the line by grepping the surface.
 */

export { TrackCore, TrackCoreInstance, DEFAULT_BASE_URL, VERSION, type TrackCoreOptions, type ConfigureOptions } from "./client.js";

// -- end-user identity (D-012) ----------------------------------------------
// `setUser` / `clearUser` are methods on the client; these are the pieces a
// consumer needs to validate an id themselves — at a form boundary, say —
// before it reaches the SDK.
export {
  EXTERNAL_ID_HEADER,
  EXTERNAL_ID_MAX_CODE_POINTS,
  assertValidExternalId,
} from "./identity.js";
export type { ExtractLabelOptions, LabelImage } from "./resources/label.js";
export { MAX_PHOTOS_PER_CALL } from "./resources/image.js";
export { consumedQuantityFor } from "./measurements.js";
export type { PhotoScan, PhotosRecognition, RecognizeImageOptions, RecognizePhotosOptions } from "./resources/image.js";
export type { SearchSpeechOptions } from "./resources/nlp.js";

// -- the numeric contract ---------------------------------------------------
export { Decimal, isDecimal } from "./decimal.js";

// -- errors (SDK-C3) --------------------------------------------------------
export {
  TrackCoreError,
  TrackCoreAPIError,
  TrackCoreClientError,
  RequestError,
  AuthenticationError,
  AuthorizationError,
  ResourceError,
  RateLimitError,
  ServerError,
  DependencyError,
  MaintenanceError,
  ConfigurationError,
  ConnectionError,
  TimeoutError,
  AbortError,
  ProtocolError,
  ValidationError,
  isTrackCoreError,
  isAPIError,
  isErrorOfCode,
  isErrorOfReason,
  type APIErrorInit,
  type ConfigurationErrorReason,
  type ErrorFields,
} from "./errors.js";

export {
  ALL_ERROR_CODES,
  ERROR_CODES,
  errorCodeSpec,
  isErrorCode,
  type ErrorCodeSpec,
  type RetryAfterPolicy,
  type TrackCoreErrorCategory,
  type TrackCoreErrorCode,
  type TrackCoreErrorField,
} from "./codes.js";
export {
  ALL_ERROR_DOMAINS,
  ALL_ERROR_REASONS,
  ERROR_REASONS,
  errorReasonSpec,
  isErrorDomain,
  isErrorReason,
  type ErrorReasonSpec,
  type TrackCoreErrorDomain,
  type TrackCoreErrorReason,
} from "./reasons.js";

// -- tree-shakeable resource functions (SDK-W5) -----------------------------
export {
  searchFoods,
  autocompleteFoods,
  getFood,
  batchFoods,
  lookupBarcode,
  AUTOCOMPLETE_MAX_LIMIT,
  BATCH_MAX_IDS,
  QUERY_MAX_LENGTH,
  QUERY_MIN_LENGTH,
  type AutocompleteFoodsParams,
  type BatchFoodsOptions,
  type GetFoodOptions,
  type HasTransport,
  type LookupBarcodeOptions,
  type SearchFoodsParams,
} from "./resources/foods.js";

// -- models (PLACEHOLDERS — T-107 regenerates these from the OpenAPI spec) ---
export type {
  BarcodeFormat,
  BarcodeLookup,
  BarcodeStatus,
  BatchReadResult,
  Capability,
  CapabilityCatalogue,
  CarbohydrateBasis,
  CookingMethod,
  DataQuality,
  EnergyReconciliation,
  Food,
  FoodId,
  FoodType,
  NutrientUnit,
  NutrientValue,
  NutritionDocument,
  NlpItem,
  Measurement,
  RecipeIngredientLine,
  NlpItemStatus,
  NlpResult,
  ProbeOk,
  Provenance,
  ProvenanceSource,
  ReconciliationBasis,
  ReconciliationReason,
  AutocompleteResults,
  FoodSuggestion,
  SearchResults,
  Serving,
  ServingId,
  Timestamp,
} from "./models.js";

// -- transport, retry and caching -------------------------------------------
export { MemoryResponseCache, type CacheEntry, type ResponseCache } from "./cache.js";
export {
  DEFAULT_RETRY_POLICY,
  backoffDelay,
  decideRetry,
  parseRetryAfter,
  type AttemptOutcome,
  type RetryContext,
  type RetryDecision,
  type RetryPolicy,
} from "./retry.js";
export { Transport, type Diagnostic, type FetchLike, type RequestOptions, type SuccessfulResponse, type TransportOptions } from "./transport.js";

// -- credentials and runtime detection --------------------------------------
export { Credential, parseApiKey, checkCredential, type KeyEnvironment, type KeyKind, type ParsedApiKey } from "./credentials.js";
export { detectRuntime, type RuntimeInfo, type RuntimeKind } from "./environment.js";

// -- the lexeme-preserving parser, for anyone wrapping the API themselves ----
export { parseJson, parseStrict, hasNativeSourceAccess, JsonParseError, type JsonObject, type JsonValue } from "./json.js";

// ---------------------------------------------------------------------------
// Diary, custom foods and sessions
// ---------------------------------------------------------------------------
export { SESSION_HEADER } from "./identity.js";
export type {
  DayParams,
  RangeParams,
  LogFoodParams,
  EditPortionParams,
  CreateMealParams,
  EditMealParams,
  CopyParams,
  SetGoalParams,
  GoalParams,
  ListOwnFoodsParams,
} from "./resources/diary.js";
export type { ProfilePatch, ProfileReadOptions } from "./resources/profile.js";
export type { CalculateParams, PlanReadOptions } from "./resources/nutrition.js";
export type {
  HealthRecordInput,
  LogHealthParams,
  HealthRecordsParams,
  DeleteHealthParams,
  HealthDailyParams,
} from "./resources/health.js";
export type {
  CustomServing,
  CreateCustomFoodParams,
  UpdateCustomFoodParams,
  RecipeIngredient,
  CreateRecipeParams,
  UpdateRecipeParams,
} from "./resources/ownfoods.js";
export { createSession, type CreateSessionParams } from "./resources/auth.js";
export type { EraseUserOptions } from "./resources/users.js";
export type {
  DailyNutrition,
  DiaryMealEntry,
  MealFlags,
  DiaryMeal,
  DiaryMeals,
  DiaryRangeDay,
  DiaryRange,
  LoggedFood,
  Card,
  CardList,
  DeletionReceipt,
  ReorderResult,
  CopyResult,
  SessionToken,
  ErasureReceipt,
  Goal,
  DayWeight,
  DayCounter,
  Sex,
  ActivityLevel,
  GoalKind,
  Profile,
  ProfileOnboarding,
  OwnFoodSearchResults,
  OwnFoodSearchResult,
  OwnFoodPage,
  CalculateResult,
  MacroSplit,
  NutritionPlan,
  PlanFigures,
  PlanInputs,
  HealthPlatform,
  HealthSource,
  HealthRejectionCode,
  HealthRejection,
  HealthUploadResult,
  HealthRecord,
  HealthRecords,
  HealthDeleteResult,
  HealthAggregation,
  HealthDailyValue,
  HealthDailyDay,
  HealthDaily,
} from "./models.js";
