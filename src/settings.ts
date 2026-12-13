/**
 * Durable preference contract shared by both halves: the Host registers the
 * namespace schema, the browser binds the same namespace. The section is flat
 * because `set`/`unset` address top-level fields only.
 *
 * @module dsh-llm-codebuddy/settings
 */

/** Settings namespace this plugin owns in the user-settings document. */
export const CODEBUDDY_SETTINGS_NAMESPACE = 'llm-codebuddy'

/** Field: whether the sidebar foot renders the allowance indicator. */
export const SHOW_USAGE_FIELD = 'showUsage'

/** Field: optional custom quota cap, overriding the meter's reported limit. */
export const CUSTOM_LIMIT_FIELD = 'customLimit'

/** Field: unit the custom quota cap is entered and displayed in. */
export const CUSTOM_LIMIT_UNIT_FIELD = 'customLimitUnit'

/** Field: used-percentage at which the indicator fill turns the danger color. */
export const DANGER_PCT_FIELD = 'dangerPct'

/** Field: preferred display order of the provider's model ids in the selector. */
export const MODEL_ORDER_FIELD = 'modelOrder'

/** Field: provider model ids hidden from the selector menu. */
export const HIDDEN_MODELS_FIELD = 'hiddenModels'

/** Field: hide every provider model, including ones the catalog adds later. */
export const HIDE_ALL_MODELS_FIELD = 'hideAllModels'

/** Field: model ids shown despite {@link HIDE_ALL_MODELS_FIELD}. */
export const SHOWN_MODELS_FIELD = 'shownModels'

/** Default for {@link SHOW_USAGE_FIELD}: the indicator shows unless hidden. */
export const DEFAULT_SHOW_USAGE = true

/** Default for {@link DANGER_PCT_FIELD}. */
export const DEFAULT_DANGER_PCT = 90

/**
 * Default for {@link MODEL_ORDER_FIELD}: the catalog's own order. A factory,
 * since the value reaches snapshots callers may mutate.
 */
export function defaultModelOrder(): string[] {
  return []
}

/** Default for {@link HIDDEN_MODELS_FIELD}: nothing is hidden. */
export function defaultHiddenModels(): string[] {
  return []
}

/** Default for {@link SHOWN_MODELS_FIELD}: no exception is kept. */
export function defaultShownModels(): string[] {
  return []
}

/** Default for {@link HIDE_ALL_MODELS_FIELD}: every model is shown. */
export const DEFAULT_HIDE_ALL_MODELS = false

/**
 * Smallest accepted {@link CUSTOM_LIMIT_FIELD}.
 *
 * Zero is a real budget of zero — distinct from an absent field ("follow the
 * meter") — so the browser renders an unset cap as an empty input and a zero
 * cap as `0`.
 */
export const CUSTOM_LIMIT_MIN = 0

/**
 * Units the custom cap may be expressed in.
 *
 * Only `credit` crosses the RPC boundary or reaches the durable document; the
 * currencies are a browser-side presentation choice, converted in the client.
 */
export type CreditUnit = 'credit' | 'usd' | 'cny'

/** Every {@link CreditUnit}, in the order a selector offers them. */
export const CREDIT_UNITS = ['credit', 'cny', 'usd'] as const satisfies readonly CreditUnit[]

/** Default for {@link CUSTOM_LIMIT_UNIT_FIELD}: the meter's own unit. */
export const DEFAULT_CREDIT_UNIT: CreditUnit = 'credit'

/** Whether a value is one of {@link CREDIT_UNITS}. */
export function isCreditUnit(value: unknown): value is CreditUnit {
  return typeof value === 'string' && (CREDIT_UNITS as readonly string[]).includes(value)
}

/** Smallest accepted {@link DANGER_PCT_FIELD}. */
export const DANGER_PCT_MIN = 1

/** Largest accepted {@link DANGER_PCT_FIELD}. */
export const DANGER_PCT_MAX = 100

/**
 * The durable CodeBuddy section. `customLimit` stays optional on purpose: an
 * absent field means "follow the meter's limit", not a zero budget.
 *
 * Every amount here is in **credits** — the unit field only says how the
 * browser renders and accepts that one figure, so the Host never performs a
 * currency conversion.
 */
export interface CodeBuddySettings {
  /** Whether the sidebar foot renders the allowance indicator. */
  showUsage: boolean
  /** Custom quota cap, when the user set one. Always credits, never a currency. */
  customLimit?: number
  /** Unit {@link customLimit} is entered and displayed in. */
  customLimitUnit: CreditUnit
  /** Used-percentage at which the indicator fill turns the danger color. */
  dangerPct: number
  /**
   * Preferred display order of the provider's model ids. Unlisted ids keep the
   * catalog's order after the listed ones, so a new model appears at the foot.
   */
  modelOrder: string[]
  /** CodeBuddy provider model ids hidden from the selector's menu rows. */
  hiddenModels: string[]
  /** Hide every provider model, including ones the catalog adds later. */
  hideAllModels: boolean
  /** Model ids kept visible while {@link hideAllModels} stands. */
  shownModels: string[]
}

/** One top-level field of the durable section; the unit of a scope write. */
export type CodeBuddySettingsField = keyof CodeBuddySettings
