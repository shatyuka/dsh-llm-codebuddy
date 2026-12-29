import { describe, expect, it } from 'vitest'
import { SlotCore } from '@deepseek-ai/dsh-client-ui-slots'
import { MODEL_SEAT_SLOT_OPTIONS, modelSelectable } from '../../src/client/model-seat.js'
import type { SubagentAddressLike } from '../../src/client/model-seat.js'

/**
 * The official seat's declaration, from
 * `@deepseek-ai/dsh-client-ui-model-selection/src/client/index.ts`.
 */
const OFFICIAL_CHILDREN = {
  'conversation.input.model.label': { kind: 'single', scope: 'session', inline: true },
  'conversation.input.model.teamIcon': { kind: 'single', scope: 'session', inline: true },
  'conversation.input.model.options': { kind: 'list', scope: 'session' },
  'conversation.input.model.pane': { kind: 'keyed', scope: 'session' },
}

/** A slot core whose root declares `conversation.input.model`, as the composer does. */
function composerSlots(): SlotCore {
  const core = new SlotCore()
  core.registerFactory({
    name: 'conversation.input',
    children: { 'conversation.input.model': { kind: 'single', scope: 'session' } },
  } as never, () => null)
  return core
}

/** Register the official seat the way its own `apply` does. */
function registerOfficial(core: SlotCore): void {
  core.register({
    name: 'conversation.input.model',
    locale: 'model',
    children: OFFICIAL_CHILDREN,
    inject: () => ({}),
  } as never, () => null)
}

describe('model seat slot registration', () => {
  it('declares no children, because the official seat owns them', () => {
    expect(MODEL_SEAT_SLOT_OPTIONS).not.toHaveProperty('children')
  })

  it('shadows the official seat at a lower priority', () => {
    expect(MODEL_SEAT_SLOT_OPTIONS.priority).toBeLessThan(0)
  })

  it('registers after the official seat without a duplicate-child error', () => {
    const core = composerSlots()
    registerOfficial(core)
    // `SlotCore.register` throws on a second declaration of the same child, so
    // this fails the moment `children` is added back to the shadow.
    expect(() => core.register({
      ...MODEL_SEAT_SLOT_OPTIONS,
      inject: () => ({}),
    } as never, () => null)).not.toThrow()
  })

  it('registers first without breaking the official seat', () => {
    const core = composerSlots()
    core.register({ ...MODEL_SEAT_SLOT_OPTIONS, inject: () => ({}) } as never, () => null)
    // Load order is not guaranteed, so the reverse order must hold too.
    expect(() => registerOfficial(core)).not.toThrow()
  })

  it('rejects a shadow that re-declares the official children', () => {
    const core = composerSlots()
    registerOfficial(core)
    // Guards the reason the shadow declares nothing: the core has no shadow
    // exception for a duplicate child.
    expect(() => core.register({
      ...MODEL_SEAT_SLOT_OPTIONS,
      children: OFFICIAL_CHILDREN,
      inject: () => ({}),
    } as never, () => null)).toThrow(/already declared/u)
  })
})

/**
 * The official rule, copied from
 * `@deepseek-ai/dsh-client-ui-model-selection/src/client/directory.ts`.
 * The seat cannot import it (the package does not export it from `/client`),
 * so this pins the two implementations to the same answers.
 */
function officialModelSelectable(address: SubagentAddressLike | undefined): boolean {
  return address === undefined || address.mode === 'continuable'
}

const ADDRESSES: (SubagentAddressLike | undefined)[] = [
  undefined,
  { mode: 'one-shot' },
  { mode: 'continuable' },
  { mode: 'unknown' },
]

describe('modelSelectable', () => {
  it('offers selection to an ordinary Session', () => {
    expect(modelSelectable(undefined)).toBe(true)
  })

  it('offers selection to a continuable subagent', () => {
    expect(modelSelectable({ mode: 'continuable' })).toBe(true)
  })

  it('refuses a one-shot subagent', () => {
    expect(modelSelectable({ mode: 'one-shot' })).toBe(false)
  })

  it('refuses a child whose mode is unknown', () => {
    expect(modelSelectable({ mode: 'unknown' })).toBe(false)
  })

  it('answers exactly as the official rule does', () => {
    for (const address of ADDRESSES) {
      expect(modelSelectable(address), JSON.stringify(address)).toBe(officialModelSelectable(address))
    }
  })

  it('is a pure widening of the pre-0.2.3 rule', () => {
    // Before alpha.3 only an ordinary Session counted, which made a
    // continuable subagent lose model selection. Every address the old rule
    // accepted stays accepted.
    const oldRule = (address: SubagentAddressLike | undefined): boolean => address === undefined
    for (const address of ADDRESSES) {
      if (oldRule(address)) expect(modelSelectable(address), JSON.stringify(address)).toBe(true)
    }
  })
})
