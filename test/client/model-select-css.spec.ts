import { describe, expect, it } from 'vitest'
import { MODEL_SELECT_CSS } from '../../src/client/model-select-css.js'

/**
 * Every `:hover` rule must sit inside `@media (hover: hover)`, so a touch
 * device never keeps a stuck hover background after a tap. The official seat
 * wraps the same four selectors.
 */
function hoverRulesOutsideMediaQuery(css: string): string[] {
  const stripped = css.replace(/@media\s*\([^)]*\)\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gu, '')
  return [...stripped.matchAll(/[^{}]*:hover[^{}]*\{/gu)].map(match => match[0].trim())
}

describe('model seat stylesheet', () => {
  it('keeps every hover rule behind a hover media query', () => {
    expect(hoverRulesOutsideMediaQuery(MODEL_SELECT_CSS)).toEqual([])
  })

  it('wraps the four selectors the official seat wraps', () => {
    for (const selector of ['.cbms-trigger:hover', '.cbms-searchClear:hover', '.cbms-option:not(.cbms-modelOption):hover', '.cbms-cell:hover']) {
      const wrapped = new RegExp(`@media\\s*\\(hover:hover\\)\\{[^}]*${selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}`, 'u')
      expect(MODEL_SELECT_CSS, selector).toMatch(wrapped)
    }
  })

  it('leaves focus-visible outside the media query, so keyboard focus always shows', () => {
    for (const selector of ['.cbms-trigger:focus-visible', '.cbms-searchClear:focus-visible', '.cbms-option:focus-visible', '.cbms-cell:focus-visible']) {
      expect(MODEL_SELECT_CSS, selector).toContain(selector)
      const wrapped = new RegExp(`@media\\s*\\(hover:hover\\)\\{[^}]*${selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}`, 'u')
      expect(MODEL_SELECT_CSS, selector).not.toMatch(wrapped)
    }
  })

  it('enlarges the search input on a coarse pointer, so a phone does not zoom on focus', () => {
    expect(MODEL_SELECT_CSS).toMatch(/@media\s*\(pointer:coarse\)\{\.cbms-searchRow \.cbms-search input\{font-size:16px\}\}/u)
  })

  it('anchors the menu to the trigger with CSS anchor positioning', () => {
    expect(MODEL_SELECT_CSS).toContain('anchor-name:var(--cbms-anchor)')
    expect(MODEL_SELECT_CSS).toContain('position-anchor:var(--cbms-anchor)')
  })

  it('places the menu with position-area and five position-try fallbacks', () => {
    expect(MODEL_SELECT_CSS).toContain('position-area:top span-left')
    expect(MODEL_SELECT_CSS).toContain('position-try-fallbacks:flip-inline,flip-block,flip-block flip-inline,--cbms-model-tall,--cbms-model-viewport')
    expect(MODEL_SELECT_CSS).toContain('@position-try --cbms-model-tall')
    expect(MODEL_SELECT_CSS).toContain('@position-try --cbms-model-viewport')
    expect(MODEL_SELECT_CSS).not.toContain('right:anchor(right)')
  })

  it('matches the official trigger geometry', () => {
    expect(MODEL_SELECT_CSS).toContain('max-width:360px')
    expect(MODEL_SELECT_CSS).toContain('border-radius:var(--dsw-radius-sm)')
    expect(MODEL_SELECT_CSS).toContain('font-weight:400')
  })

  it('renders the Team mode as a grid with the info-color glyph and caption', () => {
    expect(MODEL_SELECT_CSS).toContain('.cbms-teamMode{display:grid;grid-auto-flow:column}')
    expect(MODEL_SELECT_CSS).toContain('.cbms-teamIcon{display:var(--dsh-composer-model-text-display,contents)}')
    expect(MODEL_SELECT_CSS).toContain('color:var(--dsw-alias-button-info-fill)')
  })

  it('only scrolls a groups container that is not hidden', () => {
    expect(MODEL_SELECT_CSS).toContain('.cbms-groups:not([hidden])')
    expect(MODEL_SELECT_CSS).not.toMatch(/\.cbms-groups\{min-height:0;overflow-y:auto\}/u)
  })
})
