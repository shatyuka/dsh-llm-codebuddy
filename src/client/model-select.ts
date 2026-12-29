/**
 * Replacement composer model seat: shadows `conversation.input.model` with a
 * CodeBuddy-flavoured list that shows tags, credit multipliers, and tooltips.
 *
 * This component reads the *same* shared `ModelDirectory` store the official
 * seat and the /model popup use (so selection state stays identical), and
 * enriches each row through this plugin's own `/codebuddy` RPC channel, which
 * serves the raw catalog facts CodeBuddy discloses.
 *
 * @module dsh-llm-codebuddy/model-select
 */

import type { ComponentType, Key, ReactElement, ReactNode } from 'react'
import { createElement as h, Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconCloseFillRegular,
  IconDataOutlineRegular,
  IconWarningOutlineRegular,
  Input,
  MenuGroup,
  MenuSurface,
  observeStickyMenuGroups,
  StateDot,
  Tag,
  Toast,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { ModelLabelOwner, ModelSelectInjected } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { TeamProjection } from '@deepseek-ai/dsh-agent-team/client'
import type { Translate, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CODEBUDDY_PROVIDER } from '../constants.js'
import { ModelChildOutlet, ModelLabelOutlet, ModelTeamIconOutlet, OPTIONS_SLOT, PANE_SLOT } from './label-outlet.js'
import type { LabelSlotFace } from './label-outlet.js'
import { badgesOf, creditsOf, rowRate } from './model-badges.js'
import { isModelHidden, orderModelsById } from './model-order.js'
import { useCodeBuddyPrefs } from './prefs.js'
import type { CodeBuddyPrefs } from './prefs.js'
import type { CodeBuddyModelEntry } from '../protocol.js'

/**
 * Which pane the dropdown shows: the root menu, one drilled-in list, or a
 * plugin-owned detail pane reached through `conversation.input.model.options`.
 *
 * A shadowing seat cannot declare the `options` / `pane` children (the slot core
 * rejects a duplicate declaration), so it gets no `renderSlot`; `ModelChildOutlet`
 * renders both cells over the public registry surface instead, which is what
 * makes `openPane` below resolve to a real pane.
 */
type Pane =
  | { kind: 'root' }
  | { kind: 'model' }
  | { kind: 'effort' }
  | { kind: 'detail', pane: { key: string, title: string } }

/** Any pane reached by drilling from the root menu. */
type DrilledPane = Exclude<Pane, { kind: 'root' }>

const ROOT_PANE: Pane = { kind: 'root' }
const MODEL_PANE: DrilledPane = { kind: 'model' }
const EFFORT_PANE: DrilledPane = { kind: 'effort' }

/**
 * Translate function over the official `model` locale namespace, registered
 * by `@deepseek-ai/dsh-client-ui-model-selection` (a declared dependency of
 * this plugin, so its dictionaries exist by the time this seat renders).
 * Copy lives with the shell: the seat stays in sync with the shell's own
 * wording automatically.
 */
export type ModelSelectT = TranslateNS<'model'>

/** One enriched model row: the shared Host/browser catalog projection. */
export type EnrichedModel = CodeBuddyModelEntry

/** Official shared model-directory face injected into the composer seat. */
export type ModelDirectoryFace = ModelSelectInjected

const ACCOUNT_PROVIDER = 'deepseek-account'

const OFFICIAL_PROVIDER = 'deepseek-official'

function providerRank(id: string): number {
  return id === ACCOUNT_PROVIDER ? 0 : id === OFFICIAL_PROVIDER ? 1 : 2
}

/** Account and official providers first (`toSorted` needs ES2023). */
function orderModelProviders<T extends { readonly id: string }>(groups: readonly T[]): T[] {
  return [...groups].sort((left, right) => providerRank(left.id) - providerRank(right.id))
}

/**
 * Localize one `deepseek-official` row's description through the shared `model`
 * dictionaries, whose naming rule is deterministic:
 * `deepseek-v4-flash` ↔ `option.deepseekV4Flash.description`. The key is
 * derived, never tabulated, so new official models localize with no change
 * here; a translate miss returns the key itself, which keeps the catalog text.
 */
const BUILTIN_DESCRIPTION_PROVIDER = 'deepseek-official'

/** kebab-case model id (`deepseek-v4-flash`) → camelCase segment (`deepseekV4Flash`). */
const camelCase = (id: string): string =>
  id.split('-').map((part, index) => index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)).join('')

function builtinDescriptionOf(
  providerId: string,
  model: { id: string, description?: string },
  t: ModelSelectT,
): string | undefined {
  if (providerId !== BUILTIN_DESCRIPTION_PROVIDER || model.description === undefined) return model.description
  // Derived keys sit outside the typed union by construction; the widened view
  // is the same runtime function.
  const wide = t as Translate<string>
  const key = `option.${camelCase(model.id)}.description`
  const localized = wide(key)
  return localized !== key ? localized : model.description
}

/**
 * Fetch the enriched CodeBuddy catalog, refreshed on every menu open and
 * whenever the harness catalog behind the open menu changes.
 *
 * Each open asks the host, which bypasses its own config-cache TTL (subject to
 * a short floor) so a server-side add or delete is reflected rather than
 * pinning stale tags/credits for up to five minutes. `catalogKey` is the set of
 * group/model ids currently rendered: a Host-side add or delete republishes the
 * harness catalog, which changes this key and refetches the enrichment in the
 * same breath — without it, an already-open menu would gain a new row with no
 * enrichment (bare name plus the credit-multiplier description) until the user
 * closed and reopened it.
 *
 * Entries are keyed `provider/model`, the same composite the official seat
 * identifies rows by: another provider may list the same model id, and the
 * prefixed key keeps its rows from matching CodeBuddy's enrichment.
 */
function useEnrichedCatalog(rpc: EnrichedCatalogRpc, open: boolean, catalogKey: string): Map<string, EnrichedModel> {
  const [entries, setEntries] = useState<Map<string, EnrichedModel>>(() => new Map())
  useEffect(() => {
    if (!open) return
    let stopped = false
    void rpc.models().then((models) => {
      if (stopped || models === undefined) return
      const map = new Map<string, EnrichedModel>()
      for (const model of models) map.set(`${CODEBUDDY_PROVIDER}/${model.id}`, model)
      setEntries(map)
    }).catch(() => { /* enrichment is advisory; rows render bare on failure */ })
    return () => { stopped = true }
  }, [rpc, open, catalogKey])
  return entries
}

/** The minimal RPC face the seat needs for enrichment. */
export interface EnrichedCatalogRpc {
  models: () => Promise<EnrichedModel[] | undefined>
}

/**
 * Keep Tooltip's native anchor contract while adapting its text-only label type
 * to the richer React content that the runtime already renders as children.
 */
type NativeTooltipProps = Parameters<typeof Tooltip>[0]
type RichTooltipProps = Omit<NativeTooltipProps, 'label' | 'children'> & { key?: Key, label: ReactElement }
const richTooltip = ({ label, ...props }: RichTooltipProps, children: NativeTooltipProps['children']): ReactElement =>
  h(Tooltip, { ...props, label: label as unknown as NativeTooltipProps['label'], children })

/** Rich hover content for one model row. */
function modelTooltipContent(
  providerId: string,
  model: { id: string, name: string, description?: string },
  enriched: EnrichedModel | undefined,
  t: ModelSelectT,
): ReactElement {
  const badges = badgesOf(enriched?.tags)
  const promotion = enriched?.promotion
  // CodeBuddy's description arrives pre-localized; other providers fall back
  // to the catalog text, with DeepSeek's built-in wording localized.
  const description = enriched?.description ?? builtinDescriptionOf(providerId, model, t)
  const promotionText = promotion?.text
  return h('div', { className: 'cbms-tip' },
    h('div', { className: 'cbms-tipNameRow' },
      h('span', { className: 'cbms-tipName' }, model.name),
      h('span', { className: 'cbms-tipId' }, model.id),
    ),
    badges.length > 0 || promotion !== undefined ? h('div', { className: 'cbms-tipTags' },
      badges.map((badge) => h('span', {
        key: badge.key,
        className: 'cbms-tag',
        style: { color: badge.color, borderColor: badge.color },
      }, badge.label)),
      promotion !== undefined ? h('span', {
        key: 'promotion',
        className: 'cbms-tag',
        style: { color: promotion.color, borderColor: promotion.color },
      }, promotion.label) : null,
    ) : null,
    description !== undefined && description.length > 0
      ? h('div', { className: 'cbms-tipDesc' }, description)
      : null,
    promotionText !== undefined && promotionText.length > 0
      ? h('div', { className: 'cbms-tipPromo' }, promotionText)
      : null,
  )
}

/**
 * The composer model seat with CodeBuddy display enrichment.
 *
 * Props mirror the official seat's contract (`conversation.input.model`):
 * owner share `locked` plus the injected face over the shared directory.
 * Beyond the contract, this plugin passes its preference store (`prefs`) so
 * the CodeBuddy group's rows follow the arrangement made on the settings page.
 */
export function CodeBuddyModelSelect({
  locked,
  available,
  directory,
  load,
  select,
  resolveText,
  rpc,
  t,
  prefs,
  labelSlot,
  teamEnabled: teamEnabledProp,
  useMobile,
  useDocumentPortal,
  // Session standard shares the label contributors expect (sessionId, the
  // Session hooks and useProjection), forwarded untouched to the shadowed
  // child slots. The Team toggle reads useProjection('agentTeam') from here.
  ...standard
}: {
  locked: boolean
  rpc: EnrichedCatalogRpc
  t: ModelSelectT
  prefs: CodeBuddyPrefs
  labelSlot: LabelSlotFace
  /** Explicit Team-mode override; otherwise read through `useProjection('agentTeam')`. */
  teamEnabled?: boolean
  useMobile: () => boolean
  useDocumentPortal: () => ComponentType<{ children?: ReactNode }>
} & ModelDirectoryFace): ReactElement | null {
  const state = useSyncExternalStore(
    (fn) => directory.subscribe(fn),
    () => directory.getSnapshot(),
    // Third argument = server snapshot, keeping hydration reads consistent
    // with the client one (the directory snapshot is safe on the server).
    () => directory.getSnapshot(),
  )
  const mobile = useMobile()
  const Portal = useDocumentPortal()
  // The official 0.4.0 seat reads the Agent Teams projection through the
  // Session standard hook and shows the Team icon while teamwork is enabled.
  // Tolerate environments where the hook is absent (older hosts/tests).
  const useProjection = (standard as Record<string, unknown>)['useProjection'] as
    | ((key: 'agentTeam', selector?: (value: TeamProjection | undefined) => unknown) => unknown)
    | undefined
  const projectedTeam = typeof useProjection === 'function'
    ? useProjection('agentTeam', value => value?.enabled === true)
    : undefined
  const teamEnabled = teamEnabledProp ?? projectedTeam === true
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<Pane>(ROOT_PANE)
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null)
  const [selectionFocus, setSelectionFocus] = useState(false)
  const lastActionRef = useRef<'load' | 'select'>('load')
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null)
  const toastSeq = useRef(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const groupsRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const id = useId()
  const anchorStyle: CSSProperties & Record<'--cbms-anchor', string> = {
    '--cbms-anchor': `--cbms-model-${id.replace(/[^\w-]/g, '')}`,
  }

  // The account route shows its localized name, not the catalog's.
  const accountProviderName = t('provider.account')
  const groups = useMemo(
    () => orderModelProviders(state.groups).map((group) => ({
      ...group,
      provider: {
        id: group.id,
        name: group.id === ACCOUNT_PROVIDER ? accountProviderName : group.name,
      },
    })),
    [state.groups, accountProviderName],
  )

  // Render one trigger/menu/option name through the shadowed label slot. The
  // fallback mirrors the official seat: badge before the name in the trigger,
  // after it in menus.
  const renderLabel = (
    provider: ModelLabelOwner['provider'],
    model: ModelLabelOwner['model'],
    placement: ModelLabelOwner['placement'],
    selected: boolean,
  ): ReactElement => {
    const badge = model.badge
    return h(ModelLabelOutlet, {
      key: `${provider.id}/${model.id}/${placement}`,
      face: labelSlot,
      owner: { provider, model, placement, selected },
      standard: standard as unknown as Record<string, unknown>,
      fallback: badge === undefined ? model.name : h('span', { className: 'cbms-badgedName' },
        placement === 'trigger' ? h(Fragment, null,
          h(Tag, { className: 'cbms-badge', tone: badge.tone }, resolveText(badge.text)),
          ' ') : null,
        h('span', { className: 'cbms-badgedNameText' }, model.name),
        placement === 'trigger' ? null : h(Fragment, null,
          ' ',
          h(Tag, { className: 'cbms-badge', tone: badge.tone }, resolveText(badge.text))),
      ),
    })
  }

  // Durable arrangement of this provider's rows, owned by the settings page.
  // The seat re-renders as the arrangement changes, so an edit while the menu
  // is open lands immediately.
  const { modelOrder, hiddenModels, hideAllModels, shownModels } = useCodeBuddyPrefs(prefs)
  const visibility = useMemo(
    () => ({ hiddenModels, hideAllModels, shownModels }),
    [hiddenModels, hideAllModels, shownModels],
  )

  // The menu's view of each group: the CodeBuddy group follows the persisted
  // order and drops hidden ids, so they disappear from search as well; other
  // providers render exactly as the catalog holds them. `choices` below stays
  // unfiltered, so a hidden current selection keeps its trigger caption and
  // its effort pane — hiding only removes the row from the menu.
  const displayGroups = useMemo(() => groups.map((group) => group.id === CODEBUDDY_PROVIDER
    ? {
      ...group,
      models: orderModelsById(group.models, modelOrder).filter((model) => !isModelHidden(model.id, visibility)),
    }
    : group), [groups, modelOrder, visibility])

  // Identity of the rows the shared directory currently advertises, including
  // the name and harness description (the credit multiplier) so a display-fact
  // change is part of the key too. Fed to the enrichment fetch so a catalog
  // republish (a Host-side add, delete, or credit change) also refreshes the
  // per-model display facts for an already-open menu.
  const catalogKey = useMemo(
    () => state.groups.map((group) => `${group.id}:${group.models.map((model) => `${model.id}\u0000${model.name}\u0000${model.description ?? ''}`).join(',')}`).join('|'),
    [state.groups],
  )
  const enriched = useEnrichedCatalog(rpc, open, catalogKey)

  const choices = useMemo(() => groups.flatMap((group) => group.models.map((model) => ({
    group,
    model,
    selection: {
      provider: group.id,
      model: model.id,
      ...model.reasoning?.defaultEffort === undefined ? {} : { reasoningEffort: model.reasoning.defaultEffort },
    },
  }))), [groups])
  // Hidden models never render, so the search affordance counts the visible
  // rows alone — hiding down to a handful removes the search box with them.
  const visibleCount = useMemo(
    () => displayGroups.reduce((count, group) => count + group.models.length, 0),
    [displayGroups],
  )
  const showSearch = visibleCount > 4
  // One index per group, so a keystroke never re-reads the catalog.
  const groupIndexes = useMemo(
    () => displayGroups.map((group) => ({
      group,
      index: new TextSearchIndex(group.models, (model) => ({
        fuzzy: [model.name, model.id],
        substring: [model.description],
      })),
    })),
    [displayGroups],
  )
  const filteredGroups = useMemo(() => groupIndexes
    .map(({ group, index }) => ({ ...group, models: index.search(showSearch ? query.trim() : '') }))
    .filter((group) => group.models.length > 0), [groupIndexes, query, showSearch])
  const visibleModels = useMemo(
    () => filteredGroups.flatMap((group) => group.models.map((model) => ({ provider: group.id, model: model.id }))),
    [filteredGroups],
  )
  const currentVisibleIndex = visibleModels.findIndex(
    (model) => model.provider === state.current?.provider && model.model === state.current.model,
  )
  const activeModelIndex = Math.min(highlightedIndex ?? Math.max(0, currentVisibleIndex), visibleModels.length - 1)
  const currentChoice = choices[state.current === null ? -1 : choices.findIndex((c) =>
    c.selection.provider === state.current?.provider && c.selection.model === state.current.model)]
  const reasoning = currentChoice?.model.reasoning
  const effectiveEffort = state.current?.reasoningEffort ?? reasoning?.defaultEffort
  // Keeps the caption when the selection left the catalog.
  const effortLabel = currentChoice === undefined ? undefined
    : reasoning === undefined ? state.retainedEffort
      : effectiveEffort === undefined ? t('effort.providerDefault')
        : reasoning.efforts.find((level) => level.id === effectiveEffort)?.name ?? effectiveEffort
  const effortChoices = useMemo(() => reasoning === undefined ? [] : [
    ...reasoning.defaultEffort === undefined ? [{ key: 'provider-default', effort: undefined, label: t('effort.providerDefault') }] : [],
    ...reasoning.efforts.map((effort) => ({ key: `effort:${effort.id}`, effort: effort.id, label: effort.name })),
  ], [reasoning, t])

  // The selection submitted while the Host settles.
  const pending = state.pending
  const busy = pending !== null

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target) === true) return
      if (event.target instanceof Node && menuRef.current?.contains(event.target) === true) return
      setOpen(false)
    }
    // WebKit touch taps on non-clickable areas dispatch pointerdown without mousedown.
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('mousedown', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('mousedown', closeOutside)
    }
  }, [open])

  // Do not inherit a stale filter.
  useLayoutEffect(() => {
    if (!showSearch) {
      setQuery('')
      setHighlightedIndex(null)
    }
  }, [showSearch])

  /** The first focusable row a keyboard entry should land on: the checked one, else the first enabled. */
  const initialRow = (): HTMLElement | null | undefined =>
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      ?? itemRefs.current.find((item) => item !== null && !item.disabled)
      ?? triggerRef.current

  // Focus intent for the next pane render: "drill" focuses the pane's checked
  // (or first enabled) row; a drilled pane returns focus to its root cell.
  const paneFocus = useRef<'drill' | DrilledPane | null>(null)
  const previousShowSearch = useRef(showSearch)
  useEffect(() => {
    const changedSearchMode = previousShowSearch.current !== showSearch
    previousShowSearch.current = showSearch
    const intent = paneFocus.current ?? (changedSearchMode && pane.kind === 'model' ? 'drill' : null)
    paneFocus.current = null
    if (!open || intent === null) return
    if (intent === 'drill') {
      if (pane.kind === 'detail') {
        // A detail pane places its own initial focus (autoFocus commits before
        // this effect); otherwise the surface keeps the menu's keys reachable.
        if (menuRef.current?.contains(document.activeElement) !== true) (menuRef.current ?? triggerRef.current)?.focus()
        return
      }
      if (pane.kind === 'model' && showSearch && !mobile) {
        searchRef.current?.focus()
        return
      }
      initialRow()?.focus()
      return
    }
    const cell = intent.kind === 'detail'
      ? Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-model-menu-pane]') ?? [])
        .find(button => button.dataset.modelMenuPane === intent.pane.key)
      : itemRefs.current[intent.kind === 'effort' ? 1 : 0]
    if (cell !== undefined && cell !== null && !cell.disabled) cell.focus()
    else triggerRef.current?.focus()
  }, [open, pane, showSearch, mobile])

  useEffect(() => {
    const viewport = groupsRef.current
    if (viewport === null) return
    return observeStickyMenuGroups(viewport)
  }, [available, open, pane, filteredGroups])

  useLayoutEffect(() => {
    if (open && pane.kind === 'model' && activeModelIndex >= 0) {
      itemRefs.current[activeModelIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, pane, activeModelIndex, visibleModels])

  if (!available) return null

  const reload = (): void => {
    lastActionRef.current = 'load'
    load()
  }
  const show = (): void => {
    setSelectionFocus(false)
    triggerRef.current?.focus()
    setQuery('')
    setHighlightedIndex(null)
    if (currentChoice === undefined) paneFocus.current = 'drill'
    setPane(currentChoice === undefined ? MODEL_PANE : ROOT_PANE)
    setOpen(true)
    reload()
  }
  const changeQuery = (next: string): void => {
    setQuery(next)
    setHighlightedIndex(0)
  }
  const close = (restoreFocus = false): void => {
    setOpen(false)
    setPane(ROOT_PANE)
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }
  const closeAfterSelection = (): void => {
    setSelectionFocus(true)
    close(true)
  }
  /** Enter a drilled pane, focusing its checked (or first enabled) row. */
  const drill = (next: DrilledPane): void => {
    setQuery('')
    setHighlightedIndex(null)
    paneFocus.current = 'drill'
    setPane(next)
  }
  /** Leave a drilled pane for the root one, handing the keyboard back to its cell. */
  const back = (from: DrilledPane): void => {
    paneFocus.current = from
    setPane(ROOT_PANE)
  }
  /**
   * The owner share the `options` and `pane` contributors receive, as the
   * official seat builds it. `openPane` is what makes a plugin's settings pane
   * reachable: the agent-team row calls it with the key it registered under.
   */
  const controls = {
    locked: locked || busy,
    dismiss: (): void => {
      close()
      triggerRef.current?.focus()
    },
    reportFailure: (message: string): void => {
      setToast({ seq: ++toastSeq.current, text: message })
    },
  }
  const moveFocus = (offset: number): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
    ) ?? [])
    if (items.length === 0) return
    const active = items.findIndex((item) => item === document.activeElement)
    // Focus outside the rows (the trigger, which keeps it while the menu
    // opens) enters at the end the step comes from: the first row forward,
    // the last row backward.
    const next = active === -1
      ? (offset > 0 ? 0 : items.length - 1)
      : (active + offset + items.length) % items.length
    items[next]?.focus()
  }
  const onRootKeyDown = (event: React.KeyboardEvent): void => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      // Escape backs out of a drilled pane first, then closes.
      if (pane.kind === 'detail' || (pane.kind !== 'root' && currentChoice !== undefined)) back(pane)
      else close(true)
      return
    }
    if (!open) return
    if (pane.kind === 'detail' && event.key === 'Tab') {
      event.preventDefault()
      close(true)
      return
    }
    if (pane.kind === 'model' && showSearch && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      if (!busy && visibleModels.length > 0) {
        setHighlightedIndex((activeModelIndex + (event.key === 'ArrowDown' ? 1 : -1) + visibleModels.length) % visibleModels.length)
        searchRef.current?.focus()
      }
      return
    }
    if (pane.kind === 'model' && showSearch && event.target instanceof HTMLInputElement
      && (event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey))) {
      if (event.key === 'Tab' && visibleModels.length === 0) return
      event.preventDefault()
      const highlighted = visibleModels[activeModelIndex]
      if (!busy && highlighted !== undefined) choose(highlighted)
      return
    }
    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault()
        if (pane.kind !== 'root' && currentChoice !== undefined) back(pane)
        else close(true)
        return
      }
      const focused = document.activeElement
      const rows = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
      ) ?? [])
      const row = rows.find(item => item === focused)
      if (row !== undefined) {
        // Tab on a row settles like Enter.
        event.preventDefault()
        row.click()
        return
      }
      if (focused !== triggerRef.current) return
      event.preventDefault()
      if (pane.kind === 'model' && showSearch) {
        setHighlightedIndex(null)
        searchRef.current?.focus()
        return
      }
      initialRow()?.focus()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    }
  }
  const onBlur = (event: React.FocusEvent): void => {
    // Clicking a detail pane's explanation text clears focus without leaving
    // its page, which must not close the menu.
    if (pane.kind === 'detail' && event.relatedTarget === null) return
    if (event.relatedTarget instanceof Node
      && (rootRef.current?.contains(event.relatedTarget) === true || menuRef.current?.contains(event.relatedTarget) === true)) return
    close()
  }
  type SelectOutcome = Awaited<ReturnType<ModelSelectInjected['select']>>
  const settleSelection = (result: SelectOutcome): void => {
    if (result === undefined) return
    if (result.ok) {
      if (rootRef.current !== null) closeAfterSelection()
      return
    }
    const { error } = result
    toastSeq.current += 1
    setToast({
      seq: toastSeq.current,
      text: error.code === 'session/writer-held'
        ? t('error.sessionInUse')
        : t('error.action', { message: `${error.code}: ${error.message}` }),
    })
  }
  const submit = (selection: { provider: string, model: string, reasoningEffort?: string }): void => {
    lastActionRef.current = 'select'
    setSelectionFocus(true)
    triggerRef.current?.focus()
    void select(selection).then(settleSelection)
  }
  const choose = (selection: { provider: string, model: string, reasoningEffort?: string }): void => {
    if (state.current?.provider === selection.provider && state.current.model === selection.model) {
      closeAfterSelection()
      return
    }
    submit(selection)
  }
  const chooseEffort = (effort: string | undefined): void => {
    if (state.current === null) return
    if (effectiveEffort === effort) {
      closeAfterSelection()
      return
    }
    submit({
      provider: state.current.provider,
      model: state.current.model,
      ...effort === undefined ? {} : { reasoningEffort: effort },
    })
  }

  const waiting = currentChoice === undefined && state.status === 'loading'
  const modelLabel = waiting ? t('trigger.loading') : currentChoice?.model.name ?? t('trigger.fallback')
  const showTeam = teamEnabled && !waiting
  const modelsIcon = h(IconDataOutlineRegular, { size: 16 })
  const teamIcon = (size: number): ReactElement => h(ModelTeamIconOutlet, {
    face: labelSlot,
    owner: { size },
    standard: standard as unknown as Record<string, unknown>,
    fallback: size === 16 ? modelsIcon : null,
  })
  const triggerLabel = effortLabel === undefined ? modelLabel : `${modelLabel} · ${effortLabel}`
  let teamDescription: string | undefined
  try {
    teamDescription = showTeam ? t('trigger.team') : undefined
  } catch {
    // A host locale without the 0.4 Team key still renders the normal caption.
    teamDescription = undefined
  }
  const triggerDescription = teamDescription === undefined ? triggerLabel : `${triggerLabel} · ${teamDescription}`
  let triggerAria: string
  if (waiting) triggerAria = t('trigger.loading')
  else if (currentChoice === undefined) triggerAria = showTeam ? triggerDescription : t('trigger.selectAria')
  else if (showTeam || effortLabel === undefined) triggerAria = t('trigger.aria', { model: triggerDescription })
  else triggerAria = t('trigger.ariaEffort', { model: modelLabel, effort: effortLabel })

  let itemIndex = 0
  const itemRef = () => {
    const at = itemIndex++
    return (node: HTMLButtonElement | null) => {
      itemRefs.current[at] = node
    }
  }
  let modelIndex = 0

  return h('div', {
    ref: rootRef,
    className: 'cbms-root',
    onKeyDown: onRootKeyDown,
    onBlur,
    // A row press must not blur the trigger before its click lands: the menu
    // is portaled, so without this the root's blur handler would close it.
    // Pressing non-focusable card content (a provider heading, padding, status
    // text) would move focus to the body and close the card through onBlur.
    // A text target has no `closest`, so it matches neither test.
    onMouseDown: (event: React.MouseEvent) => {
      const target = event.target as Partial<Element>
      if (target.closest?.('button') != null
        || (pane.kind !== 'detail' && menuRef.current?.contains(event.target as Node) === true
          && target.closest?.('a[href], input, select, textarea, [role="button"], [contenteditable], [tabindex]') === null)
      ) event.preventDefault()
    },
  },
    h('button', {
      ref: triggerRef,
      type: 'button',
      className: `cbms-trigger${showTeam ? ' cbms-teamMode' : ''}`,
      style: anchorStyle,
      'aria-label': triggerAria,
      'aria-haspopup': 'menu',
      'aria-expanded': open,
      'aria-controls': open ? `${id}-menu` : undefined,
      title: triggerDescription,
      'aria-busy': busy,
      'data-selection-focus': selectionFocus ? '' : undefined,
      onBlur: () => { setSelectionFocus(false) },
      disabled: locked,
      onClick: () => { if (open) close(true); else show() },
    },
      // The icon slot and the label/effort pair respond to the composer's
      // compact-mode CSS variables, so the seat folds to icon-only with the
      // rest of the composer controls.
      h('span', { className: 'cbms-triggerIcon' }, showTeam ? teamIcon(16) : modelsIcon),
      h('span', { className: 'cbms-triggerLabel' },
        currentChoice === undefined
          ? modelLabel
          : renderLabel(currentChoice.group.provider, currentChoice.model, 'trigger', true)),
      showTeam ? h('span', { className: 'cbms-teamIcon' }, teamIcon(14)) : null,
      effortLabel !== undefined ? h('span', { className: 'cbms-triggerEffort' }, effortLabel) : null,
      h(IconChevronDownOutlineRegular, { className: `cbms-chevron${open ? ' cbms-chevronOpen' : ''}` }),
    ),
    open ? h(Portal, null, h(MenuSurface, {
      ref: menuRef,
      ...({ 'data-model-menu': '' } as Record<string, string>),
      tabIndex: pane.kind === 'detail' ? -1 : undefined,
      id: `${id}-menu`,
      className: `cbms-menu${pane.kind === 'root' || pane.kind === 'detail' ? ' cbms-settingsMenu' : ''}`,
      style: anchorStyle,
      role: pane.kind === 'model' || pane.kind === 'detail' ? 'group' : 'menu',
      'aria-label': pane.kind === 'detail' ? pane.pane.title : t('menu.aria'),
      'aria-busy': state.status === 'loading' || busy,
    },
      pane.kind === 'root' ? h(Fragment, null,
        h('button', {
          ref: itemRef(), type: 'button', role: 'menuitem', className: 'cbms-cell',
          onClick: () => { drill(MODEL_PANE) },
        },
          h('span', { className: 'cbms-cellLabel' }, t('menu.model')),
          h('span', { className: 'cbms-cellValue' },
            currentChoice === undefined
              ? modelLabel
              : renderLabel(currentChoice.group.provider, currentChoice.model, 'menu', true)),
          h(IconChevronRightOutlineRegular, { className: 'cbms-cellChevron' }),
        ),
        reasoning !== undefined ? h('button', {
          ref: itemRef(), type: 'button', role: 'menuitem', className: 'cbms-cell',
          onClick: () => { drill(EFFORT_PANE) },
        },
          h('span', { className: 'cbms-cellLabel' }, t('menu.effort')),
          h('span', { className: 'cbms-cellValue' }, effortLabel),
          h(IconChevronRightOutlineRegular, { className: 'cbms-cellChevron' }),
        ) : null,
        // Host-contributed rows after the model and effort cells, as the
        // official seat appends them.
        h(ModelChildOutlet, {
          face: labelSlot,
          slot: OPTIONS_SLOT,
          owner: {
            ...controls,
            openPane: (target: { key: string, title: string }): void => { drill({ kind: 'detail', pane: target }) },
          },
          standard: standard as unknown as Record<string, unknown>,
        }),
      ) : null,
      pane.kind === 'model' ? h(Fragment, null,
        showSearch ? h('div', { className: 'cbms-searchRow' },
          h(Input, {
            ref: searchRef,
            className: `cbms-search${query !== '' ? ' cbms-searchWithQuery' : ''}`,
            type: 'text',
            role: 'searchbox',
            'aria-label': t('search.placeholder'),
            'aria-controls': `${id}-models`,
            'aria-activedescendant': activeModelIndex < 0 ? undefined : `${id}-model-${activeModelIndex}`,
            placeholder: t('search.placeholder'),
            value: query,
            readOnly: busy,
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => { changeQuery(event.currentTarget.value) },
          }),
          query !== '' ? h('button', {
            type: 'button',
            className: 'cbms-searchClear',
            'aria-label': t('search.clear'),
            disabled: busy,
            onClick: () => {
              changeQuery('')
              searchRef.current?.focus()
            },
          }, h(IconCloseFillRegular, {})) : null,
        ) : null,
        state.status === 'loading' ? h('div', { className: 'cbms-status' }, t('status.loading')) : null,
        state.error !== null && lastActionRef.current === 'load' ? h('div', { className: 'cbms-error' },
          h('span', null, t('error.action', { message: state.error })),
          h('button', { type: 'button', className: 'cbms-retry', onClick: reload }, t('action.reload')),
        ) : null,
        state.failures.map((failure) => h('div', { className: 'cbms-warning', key: failure.id },
          h('span', null, t('warning.groupLoad', {
            name: failure.id === ACCOUNT_PROVIDER ? t('provider.account') : failure.name,
            message: failure.message,
          })),
          h('button', { type: 'button', className: 'cbms-retry', onClick: reload }, t('action.reload')),
        )),
        h('div', {
          ref: groupsRef,
          id: `${id}-models`,
          className: 'cbms-groups scrollable',
          role: 'menu',
          'aria-label': t('menu.model'),
          hidden: filteredGroups.length === 0,
        },
          filteredGroups.map((group) => h(MenuGroup, { key: group.id, label: group.provider.name },
            group.models.map((model) => {
              const index = modelIndex++
              const selected = state.current?.provider === group.id && state.current.model === model.id
              // Keyed `provider/model`, so other providers' rows never match.
              const extra = enriched.get(`${group.id}/${model.id}`)
              const rate = rowRate(creditsOf(extra), extra?.promotion)
              const badges = badgesOf(extra?.tags)
              const promotion = extra?.promotion
              return richTooltip({
                key: model.id,
                label: modelTooltipContent(group.id, model, extra, t),
                side: 'top',
                portal: true,
                delayMs: 300,
              }, h('button', {
                ref: itemRef(),
                type: 'button',
                role: 'menuitemradio',
                'aria-checked': selected,
                id: `${id}-model-${index}`,
                tabIndex: showSearch ? -1 : 0,
                onFocus: () => { setHighlightedIndex(index) },
                'data-highlighted': index === activeModelIndex ? '' : undefined,
                // Hover stays off model rows; the highlighted row owns the background.
                className: `cbms-option cbms-modelOption${selected ? ' cbms-selected' : ''}${index === activeModelIndex ? ' cbms-optionActive' : ''}`,
                onMouseMove: busy || index === activeModelIndex
                  ? undefined
                  : () => { if (showSearch) setHighlightedIndex(index); else itemRefs.current[index]?.focus() },
                disabled: busy,
                onClick: () => { choose({ provider: group.id, model: model.id }) },
              },
                h('span', { className: 'cbms-optionCopy' },
                  h('span', { className: 'cbms-modelName' },
                    renderLabel(group.provider, model, 'option', selected)),
                  badges.map((badge) => h('span', {
                    key: badge.key, className: 'cbms-tag',
                    style: { color: badge.color, borderColor: badge.color },
                  }, badge.label)),
                  // The promotion badge rides after the catalog badges.
                  promotion !== undefined ? h('span', {
                    key: 'promotion', className: 'cbms-tag',
                    style: { color: promotion.color, borderColor: promotion.color },
                  }, promotion.label) : null,
                ),
                // The selection check comes before the rate, so an
                // unselected row's multiplier sits flush right.
                h('span', { className: 'cbms-check' },
                  pending !== null && pending.provider === group.id && pending.model === model.id
                    ? h(StateDot, { state: 'ongoing' })
                    : selected ? h(IconCheckOutlineRegular, null) : null),
                rate !== undefined ? h('span', {
                  className: `cbms-credits${rate.promo ? ' cbms-creditsPromo' : rate.free ? ' cbms-creditsFree' : ''}`,
                  ...rate.tint === undefined ? {} : { style: { color: rate.tint } },
                }, rate.label) : null,
              ))
            }),
          )),
        ),
        state.status === 'ready' && filteredGroups.length === 0 ? h('div', {
          className: 'cbms-empty',
          role: 'status',
          // Nothing visible at all reads as "none available", not a search miss.
        }, t(visibleCount === 0 ? 'empty.models' : 'search.empty')) : null,
      ) : null,
      pane.kind === 'effort' ? h(Fragment, null,
        state.error !== null && lastActionRef.current === 'load' ? h('div', { className: 'cbms-error' },
          h('span', null, t('error.action', { message: state.error })),
          h('button', { type: 'button', className: 'cbms-retry', onClick: reload }, t('action.reload')),
        ) : null,
        effortChoices.length === 0 ? h('div', { className: 'cbms-empty' }, t('empty.efforts')) : effortChoices.map((level) => {
          const selected = effectiveEffort === level.effort
          return h('button', {
            ref: itemRef(),
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': selected,
            className: `cbms-option${selected ? ' cbms-selected' : ''}`,
            key: level.key,
            disabled: busy,
            onClick: () => { chooseEffort(level.effort) },
          },
            h('span', { className: 'cbms-optionCopy' },
              h('span', { className: 'cbms-modelName' }, level.label),
            ),
            h('span', { className: 'cbms-check' },
              pending !== null
                && pending.provider === state.current?.provider
                && pending.model === state.current.model
                && pending.reasoningEffort === level.effort
                ? h(StateDot, { state: 'ongoing' })
                : selected ? h(IconCheckOutlineRegular, null) : null),
          )
        }),
      ) : null,
      // A plugin-owned detail pane, in the same scroll container the model and
      // effort panes use. An unclaimed key renders nothing, so the menu is never
      // left on a blank pane.
      pane.kind === 'detail' ? h('div', { className: 'cbms-groups scrollable' },
        h(ModelChildOutlet, {
          face: labelSlot,
          slot: PANE_SLOT,
          entryKey: pane.pane.key,
          owner: controls,
          standard: standard as unknown as Record<string, unknown>,
        }),
      ) : null,
    )) : null,
    toast !== null ? h(Toast, {
      key: toast.seq,
      text: toast.text,
      icon: h(IconWarningOutlineRegular, null),
      // Anchored to the composer card, as the official seat's toasts are.
      anchor: rootRef.current?.closest<HTMLElement>('[data-composer-card]') ?? null,
      onDone: () => { setToast(null) },
    }) : null,
  )
}

export { MODEL_SELECT_CSS } from './model-select-css.js'
