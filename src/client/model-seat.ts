/**
 * Runtime-free facts of the shadowing model seat, kept out of the rendering
 * modules so a Node-side test can assert them without pulling the browser-only
 * client tree (its primitives import stylesheets and undeclared packages).
 *
 * @module dsh-llm-codebuddy/client/model-seat
 */

/**
 * Slot options of the shadowing model seat.
 *
 * `children` is deliberately absent: the official seat declares the label,
 * options, and pane children, and `SlotCore.register` rejects a second
 * declaration of the same child. Without its own declaration this seat gets no
 * `renderSlot`, so it reaches all three shadowed children through `label-outlet`
 * instead.
 */
export const MODEL_SEAT_SLOT_OPTIONS = {
  name: 'conversation.input.model',
  // Shadowing requires a lower priority than the shipped default 0.
  priority: -1,
  locale: 'model',
} as const

/** Direct-parent address for a child session, as `sessions.subagentAddress` reports it. */
export interface SubagentAddressLike {
  readonly mode: 'one-shot' | 'continuable' | 'unknown'
}

/**
 * Whether a Session offers model selection, matching the official seat's
 * `modelSelectable`: an ordinary Session and a continuable subagent do; a
 * one-shot or unknown child does not.
 *
 * The official package does not export `modelSelectable` from its `/client`
 * entry, so the seat keeps its own copy of the same rule. The address is
 * declared structurally rather than imported from `@deepseek-ai/dsh-subagent`,
 * which the plugin does not depend on; `sessions.subagentAddress()` is the only
 * caller, so the shape stays in step with the service.
 * @param address - direct-parent address for a child, absent for an ordinary Session.
 * @returns whether the seat may load and submit choices.
 */
export function modelSelectable(address: SubagentAddressLike | undefined): boolean {
  return address === undefined || address.mode === 'continuable'
}
