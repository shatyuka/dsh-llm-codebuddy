/**
 * Render the shadowed composer seat's child slots.
 *
 * `conversation.input.model.label`, `.teamIcon`, `.options`, and `.pane` are declared
 * exclusively by the official seat's `children` table. A seat that shadows
 * `conversation.input.model` cannot declare the same children — the slot core
 * rejects the second declaration — but the official declarations and their
 * contributors survive the shadowing. This module reads the winning
 * contributors through the public registry surface and renders them inside the
 * shadow seat, so the bundled release badge, the agent-team switch, and every
 * other contributor keep working.
 *
 * This is the closest the public surface allows to the official outlet, and it
 * mirrors that outlet's observable behavior field by field:
 *
 * - **anchor** — a `<span data-slot="…">` with `display: contents`, the
 *   addressable seam dynamic styles and DOM tooling target, around the identity
 *   wrapper the official seat itself renders;
 * - **two store reads** — the slot's registration version *and* the locale
 *   revision, so contributors arrive/retire and a language switch both
 *   re-render without the owner passing a fresh `t`;
 * - **entry identity** — keys come from the entry object, so swapping a
 *   contributor resets the boundary instead of reusing it;
 * - **crash containment** — a crashing contributor retires and the next
 *   survivor renders, as a shadowing outlet does;
 * - **cell projection** — `label` and `teamIcon` are single inline cells, `options` is a list
 *   (one row per `id`, ordered by explicit `order`), `pane` keyed (the winner
 *   whose `key` matches the requested one);
 * - **entry `inject`** — `ModelChildOutlet` runs each contributor's own
 *   business face with the session id, as the official outlet's `runInject`
 *   does. The agent-team pane receives `selectTeamMode` that way.
 *
 * The residual gap is ownership: the official outlet retires a crashed entry
 * through `SlotRendererHost.reportEntryError`, which is not on the public
 * registry surface, so retirement here is a module-level weak log keyed by the
 * entry object rather than the core's own abdication set. Consequence: the
 * core's `snapshot()` inspection view still lists a contributor this module
 * retired, and a contributor that crashes only under our seat stays live
 * elsewhere. Neither is observable in the composer, where this outlet is the
 * only renderer of these cells.
 *
 * When DSH grows a supported way for a shadowing entry to adopt the shadowed
 * entry's child declarations (or a public `reportEntryError`), this module is
 * replaced by `renderSlot` calls.
 *
 * @module dsh-llm-codebuddy/label-outlet
 */

import type { ComponentType, ReactElement, ReactNode } from 'react'
import { Component, createElement as h, Fragment, useReducer, useSyncExternalStore } from 'react'
import type { StoredEntry, Translate } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ModelLabelOwner } from '@deepseek-ai/dsh-client-ui-model-selection/client'

/** The single cell this module renders; also the anchor's `data-slot` value. */
export const LABEL_SLOT = 'conversation.input.model.label'

/** The single inline Team indicator cell in the trigger. */
export const TEAM_ICON_SLOT = 'conversation.input.model.teamIcon'

/** The root menu's appended option rows, rendered by {@link ModelChildOutlet}. */
export const OPTIONS_SLOT = 'conversation.input.model.options'

/** The plugin-owned detail panes, rendered by {@link ModelChildOutlet}. */
export const PANE_SLOT = 'conversation.input.model.pane'

/** The shadowed child cells this module renders. */
export type ChildSlotKey = typeof LABEL_SLOT | typeof TEAM_ICON_SLOT | typeof OPTIONS_SLOT | typeof PANE_SLOT

/** Public reads the shadow seat needs to render its undeclarable child slots. */
export interface LabelSlotFace {
  /** The child cells' registration ledgers (`ctx.slots` surface). */
  slots: {
    /** Re-run the outlet when a cell's registration set changes. */
    subscribe(key: ChildSlotKey, listener: () => void): () => void
    /** Monotonic registration version, the external-store snapshot. */
    version(key: ChildSlotKey): number
    /** One cell's winning entries (already skips entries the core abdicated). */
    winners(key: ChildSlotKey): readonly StoredEntry[]
    /** The raw ledger in priority order, the survivor walk's source. */
    survivors(key: ChildSlotKey): readonly StoredEntry[]
  }
  /** The shell locale runtime, read as a revision observable. */
  locale: {
    /** Re-run the outlet when a dictionary or the active locale changes. */
    subscribe(listener: () => void): () => void
    /** Monotonic locale revision, the external-store snapshot. */
    revision(): number
    /** Bind one contributor's declared namespace. */
    bind(namespace: string): Translate
  }
}

/** `display: contents` keeps the anchor out of layout: a pure address seam. */
const DISPLAY_CONTENTS = { display: 'contents' } as const

/** What {@link pickLabel} needs from a crash log: membership only. */
export interface CrashLog {
  /** Whether this seat already witnessed the entry crashing. */
  has(entry: StoredEntry): boolean
}

/**
 * Contributors already witnessed crashing, retired for the rest of their
 * registration lifetime. Weak keys: a disposed entry stays collectable, and a
 * re-registration is a new object, so a fixed contributor gets a fresh try.
 *
 * Module scope is deliberate — the core retires a crashed entry from its cell
 * globally, so a per-mount set would let the same broken component crash once
 * per placement.
 */
const retired = new WeakSet<StoredEntry>()

/**
 * Choose the contributor to render.
 *
 * With nothing retired this is exactly the cell's winner, so the outlet's
 * behavior is the core's dispatch. After a crash the winner is skipped and the
 * walk continues down the ledger in priority order, which is what a shadowing
 * outlet does when it retires a crashed entry.
 *
 * @param winner - the cell's winning entry, undefined while the cell is empty.
 * @param survivors - the raw ledger in priority order.
 * @param crashed - entries already witnessed crashing.
 * @returns the entry to render, or undefined to render the owner fallback.
 */
export function pickLabel(
  winner: StoredEntry | undefined,
  survivors: readonly StoredEntry[],
  crashed: CrashLog = retired,
): StoredEntry | undefined {
  if (winner !== undefined && !crashed.has(winner)) return winner
  // Only reachable once something retired: the ledger is the one source that
  // can still name a lower-priority survivor.
  for (const entry of survivors) {
    if (!crashed.has(entry)) return entry
  }
  return undefined
}

/**
 * Per-binder translate seats, keyed by the stable binder and refreshed per
 * locale revision — the same shape the renderer's own `localeSeat` produces.
 */
const translateSeats = new WeakMap<Translate, { revision: number, t: Translate }>()

/**
 * Derive a translate function for one locale revision.
 *
 * A binder reads the active locale at call time, so its text is always
 * current; what a memiozed contributor needs is a *fresh identity* per
 * revision so it re-renders. This wrapper supplies exactly that.
 *
 * @param base - the namespace-bound binder.
 * @param revision - current locale revision.
 * @returns a translate function with revision-scoped identity.
 */
export function revisionSeat(base: Translate, revision: number): Translate {
  const cached = translateSeats.get(base)
  if (cached !== undefined && cached.revision === revision) return cached.t
  const t: Translate = (key, params) => base(key, params)
  translateSeats.set(base, { revision, t })
  return t
}

/**
 * Compose the props one label contributor receives.
 *
 * Standard session shares come first so a contributor reads the same
 * `sessionId` and hooks it would receive from the official seat; owner props
 * win because they are the slot's contract. A contributor that declared a
 * locale namespace gets its own `t`, never the seat's model dictionary.
 *
 * @param winner - the winning label contribution.
 * @param owner - provider/model identity and placement for this occurrence.
 * @param standard - the seat's session standard props.
 * @param translate - resolver binding a contributor's locale namespace.
 * @returns the props to spread onto the contributor component.
 */
export function labelPropsOf(
  winner: StoredEntry,
  owner: ModelLabelOwner,
  standard: Readonly<Record<string, unknown>>,
  translate: (namespace: string) => Translate,
): Record<string, unknown> {
  return {
    ...standard,
    ...owner,
    ...winner.locale === undefined ? {} : { t: translate(winner.locale) },
  }
}

/** Stable React identity per entry object, so a swap resets the boundary. */
const entryIds = new WeakMap<StoredEntry, number>()
let nextEntryId = 0

function entryKeyOf(entry: StoredEntry): string {
  let id = entryIds.get(entry)
  if (id === undefined) {
    id = nextEntryId += 1
    entryIds.set(entry, id)
  }
  return `label-entry:${id}`
}

interface LabelBoundaryProps {
  /** Report the crash so the outlet retires this contributor. */
  onCrash: () => void
  /** The cell the crashed contributor belonged to, for the log. */
  slot: string
  children?: ReactNode
}

interface LabelBoundaryState {
  failed: boolean
}

/**
 * Contain a crashing contributor the way the official outlet does.
 *
 * Nothing renders on failure: the crash report re-renders the outlet with the
 * next survivor, so painting the fallback name here would flash a name that
 * the following render replaces.
 */
class LabelBoundary extends Component<LabelBoundaryProps, LabelBoundaryState> {
  override state: LabelBoundaryState = { failed: false }

  static getDerivedStateFromError(): LabelBoundaryState {
    return { failed: true }
  }

  override componentDidCatch(error: unknown): void {
    // The outlet retires the entry and re-renders with the next survivor; keep
    // the cause visible the way the official boundary does.
    console.error(`slot entry crashed in '${this.props.slot}':`, error)
    this.props.onCrash()
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

/** Resolve the child cell's winners through the keyed face, re-rendering on change. */
function useCell(face: LabelSlotFace, slot: ChildSlotKey): {
  winners: readonly StoredEntry[]
  survivors: readonly StoredEntry[]
  revision: number
  rerender: () => void
} {
  // Contributors register and retire independently of the seat; the locale
  // revision moves on a language switch. Two external stores, two ticks.
  useSyncExternalStore(
    (listener) => face.slots.subscribe(slot, listener),
    () => face.slots.version(slot),
    () => face.slots.version(slot),
  )
  const revision = useSyncExternalStore(face.locale.subscribe, face.locale.revision, face.locale.revision)
  const [, rerender] = useReducer((tick: number) => tick + 1, 0)
  return {
    winners: face.slots.winners(slot),
    survivors: face.slots.survivors(slot),
    revision,
    rerender: () => { rerender() },
  }
}

/**
 * Render one model name through the shadowed slot's winning contributor.
 *
 * @param props.face - registry and locale reads for the label cell.
 * @param props.owner - provider/model identity and placement.
 * @param props.standard - the seat's session standard props.
 * @param props.fallback - content used when no contributor renders; the
 *   catalog name plus its badge, as the official seat builds it.
 * @returns the anchored identity wrapper around the contributor or fallback.
 */
export function ModelLabelOutlet({ face, owner, standard, fallback }: {
  face: LabelSlotFace
  owner: ModelLabelOwner
  standard: Readonly<Record<string, unknown>>
  fallback: ReactNode
}): ReactElement {
  const { winners, survivors, revision, rerender } = useCell(face, LABEL_SLOT)
  const winner = pickLabel(winners[0], survivors)
  const content = winner === undefined
    ? fallback
    : h(
      LabelBoundary,
      {
        key: entryKeyOf(winner),
        slot: LABEL_SLOT,
        onCrash: () => {
          retired.add(winner)
          rerender()
        },
      },
      h(
        winner.component as ComponentType<Record<string, unknown>>,
        labelPropsOf(
          winner,
          owner,
          standard,
          namespace => revisionSeat(face.locale.bind(namespace), revision),
        ),
      ),
    )
  // Outer span: the official seat's own identity wrapper for this occurrence.
  // Inner span: the outlet anchor, so `[data-slot="…"]` selects our label the
  // same way it selects the official seat's.
  return h('span', {
    'data-provider-id': owner.provider.id,
    'data-model-id': owner.model.id,
  }, h('span', {
    'data-plugin': winner?.module ?? '',
    'data-slot': LABEL_SLOT,
    style: DISPLAY_CONTENTS,
  }, content))
}

/**
 * Render the shadowed single inline `teamIcon` cell.
 *
 * The official seat declares the cell and renders it through `renderSlot`,
 * which a shadowing seat never receives. This reaches the same contributor
 * over the public registry surface and runs its own `inject` face, so the
 * agent-team icon keeps appearing beside the effort caption and in the
 * compact trigger.
 *
 * @param props.face - registry and locale reads for the child cell.
 * @param props.owner - the icon size the trigger reserves.
 * @param props.standard - the seat's session standard props.
 * @param props.fallback - content used when no contributor renders.
 * @returns the anchored identity wrapper around the contributor or fallback.
 */
export function ModelTeamIconOutlet({ face, owner, standard, fallback }: {
  face: LabelSlotFace
  owner: { size: number }
  standard: Readonly<Record<string, unknown>>
  fallback?: ReactNode
}): ReactElement {
  const { winners, survivors, revision, rerender } = useCell(face, TEAM_ICON_SLOT)
  const winner = pickLabel(winners[0], survivors)
  const sessionId = typeof standard['sessionId'] === 'string' ? standard['sessionId'] : ''
  const content = winner === undefined
    ? fallback
    : h(
      LabelBoundary,
      {
        key: entryKeyOf(winner),
        slot: TEAM_ICON_SLOT,
        onCrash: () => {
          retired.add(winner)
          rerender()
        },
      },
      h(
        winner.component as ComponentType<Record<string, unknown>>,
        {
          ...standard,
          ...injectedOf(winner, sessionId),
          ...owner,
          ...winner.locale === undefined ? {} : { t: revisionSeat(face.locale.bind(winner.locale), revision) },
        },
      ),
    )
  return h('span', {
    'data-plugin': winner?.module ?? '',
    'data-slot': TEAM_ICON_SLOT,
    style: DISPLAY_CONTENTS,
  }, content)
}

/**
 * Run one contributor's own business face, as the official outlet does.
 *
 * The argument is declaration-derived: `sessionId` for a session-scoped slot,
 * which both cells here are. A contributor without a face renders with the
 * owner props alone; a throwing face degrades to the same.
 */
function injectedOf(entry: StoredEntry, sessionId: string): Record<string, unknown> {
  const inject = entry.inject as ((...args: unknown[]) => Record<string, unknown>) | undefined
  if (inject === undefined) return {}
  try {
    return inject(sessionId)
  } catch (error) {
    console.error(`slot entry inject failed:`, error)
    return {}
  }
}

/**
 * Render the shadowed `options` and `pane` cells.
 *
 * The official seat declares both and renders them through `renderSlot`, which
 * a shadowing seat never receives. This reaches the same contributors over the
 * public registry surface: `options` is a list (one row per `id` cell, ordered
 * by explicit `order`), `pane` is keyed (the winner whose `key` matches). The
 * agent-team switch and its settings pane are contributed this way, so without
 * this outlet they vanish while this seat shadows the official one.
 *
 * @param props.face - registry and locale reads for the child cells.
 * @param props.slot - which cell to render.
 * @param props.entryKey - for the keyed cell, the pane's registration key.
 * @param props.owner - the owner share this occurrence passes.
 * @param props.standard - the seat's session standard props.
 * @returns the anchored contributors, or nothing when the cell is unoccupied.
 */
export function ModelChildOutlet({ face, slot, entryKey, owner, standard }: {
  face: LabelSlotFace
  slot: typeof OPTIONS_SLOT | typeof PANE_SLOT
  entryKey?: string
  owner: Readonly<Record<string, unknown>>
  standard: Readonly<Record<string, unknown>>
}): ReactElement | null {
  const { winners, survivors, revision, rerender } = useCell(face, slot)
  const sessionId = typeof standard['sessionId'] === 'string' ? standard['sessionId'] : ''
  // Keyed: the one cell whose key matches. List: every id cell's winner, in
  // explicit order with the ledger's priority sequence as the tie-break.
  const cells = entryKey === undefined
    ? [...winners].sort((left, right) => (left.options.order ?? 0) - (right.options.order ?? 0))
    : winners.filter((entry) => entry.options.key === entryKey)
  const rendered = cells.flatMap((cell) => {
    // A retired winner hands the row to the next occupant of the same cell.
    const entry = [cell, ...survivors].find((candidate) =>
      candidate.options.id === cell.options.id
      && candidate.options.key === cell.options.key
      && !retired.has(candidate))
    return entry === undefined ? [] : [entry]
  })
  if (rendered.length === 0) return null
  return h(Fragment, null, ...rendered.map((entry) => h('span', {
    key: entryKeyOf(entry),
    'data-plugin': entry.module ?? '',
    'data-slot': slot,
    style: DISPLAY_CONTENTS,
  },
    h(
      LabelBoundary,
      {
        slot,
        onCrash: () => {
          retired.add(entry)
          rerender()
        },
      },
      h(
        entry.component as ComponentType<Record<string, unknown>>,
        {
          ...standard,
          ...injectedOf(entry, sessionId),
          ...owner,
          ...entry.locale === undefined ? {} : { t: revisionSeat(face.locale.bind(entry.locale), revision) },
        },
      ),
    ),
  )))
}
