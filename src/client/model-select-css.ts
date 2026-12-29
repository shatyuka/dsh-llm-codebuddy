/**
 * Scoped CSS for the composer model seat, mirroring the official ModelSelect
 * geometry. Kept in its own module so a Node-side test can assert the
 * stylesheet contract without importing the browser-only component tree.
 *
 * @module dsh-llm-codebuddy/client/model-select-css
 */
export const MODEL_SELECT_CSS = `
.cbms-root{min-width:0;position:relative}
.cbms-trigger{anchor-name:var(--cbms-anchor);min-width:0;max-width:360px;height:28px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;border-radius:var(--dsw-radius-sm);outline:none;align-items:center;gap:4px;padding:0 4px 0 8px;font-size:13px;font-weight:400;line-height:20px;display:flex}
@media (hover:hover){.cbms-trigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.cbms-trigger:focus-visible:not([data-selection-focus]){box-shadow:0 0 0 2px var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary))}
.cbms-trigger:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}
.cbms-triggerLabel{text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden}
.cbms-badgedName{vertical-align:baseline;align-items:center;gap:4px;max-width:100%;white-space:nowrap;display:inline-flex}
.cbms-badgedNameText{text-overflow:ellipsis;min-width:0;overflow:hidden}
.cbms-badge{flex:none}
.cbms-triggerEffort{text-overflow:ellipsis;white-space:nowrap;min-width:0;color:var(--dsw-alias-label-caption);flex-shrink:1000;overflow:hidden}
.cbms-triggerIcon{display:var(--dsh-composer-model-icon-display,none);flex:none;line-height:0}
.cbms-triggerLabel,.cbms-triggerEffort{display:var(--dsh-composer-model-text-display,block)}
.cbms-teamMode{display:grid;grid-auto-flow:column}
.cbms-teamIcon{display:var(--dsh-composer-model-text-display,contents)}
.cbms-teamMode:not(:disabled) :is(.cbms-teamIcon,.cbms-triggerEffort,.cbms-triggerIcon,.cbms-chevron){color:var(--dsw-alias-button-info-fill)}
.cbms-chevron{color:var(--dsw-alias-label-caption);flex:none;transition:transform .12s}
.cbms-chevronOpen{transform:rotate(180deg)}
.cbms-menu{z-index:1100;--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-sizing:border-box;position:fixed;position-anchor:var(--cbms-anchor);position-area:top span-left;margin:max(12px,var(--dsh-frame-overlay-top,12px)) 0 8px 12px;align-self:safe end;justify-self:safe end;position-try-fallbacks:flip-inline,flip-block,flip-block flip-inline,--cbms-model-tall,--cbms-model-viewport;width:fit-content;height:fit-content;min-width:min(300px,100vw - 24px);max-width:min(460px,100vw - 24px,calc(100% - 12px));max-height:min(360px,100dvh - 96px);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);border:0;border-radius:16px;flex-direction:column;padding:4px;display:flex;overflow:hidden}
.cbms-settingsMenu{width:min(300px,100vw - 24px)}
@position-try --cbms-model-tall{position-area:span-all span-left;margin:max(12px,var(--dsh-frame-overlay-top,12px)) 0 12px 12px;align-self:safe start;max-height:min(360px,calc(100dvh - 12px - max(12px,var(--dsh-frame-overlay-top,12px))))}
@position-try --cbms-model-viewport{position-area:span-all;margin:max(12px,var(--dsh-frame-overlay-top,12px)) 12px 12px;align-self:safe start;justify-self:safe start;max-height:min(360px,calc(100dvh - 12px - max(12px,var(--dsh-frame-overlay-top,12px))))}
.cbms-status,.cbms-empty{color:var(--dsw-alias-label-tertiary);padding:8px;font-size:12px;line-height:18px}
.cbms-error,.cbms-warning{background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary);border-radius:7px;justify-content:space-between;align-items:flex-start;gap:6px;margin-bottom:3px;padding:6px 7px;font-size:11px;line-height:16px;display:flex}
.cbms-warning{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-state-warn-label)}
.cbms-retry{color:inherit;font:inherit;cursor:pointer;background:0 0;border:none;flex:none;padding:0;font-weight:600}
.cbms-searchRow{flex-shrink:0;margin:2px 0 3px;position:relative}
.cbms-searchRow .cbms-search{border-radius:var(--dsw-radius-md);background:0 0;border:0 solid #0000;height:auto;padding:5px 7px;display:flex}
.cbms-searchRow .cbms-searchWithQuery{padding-right:34px}
.cbms-searchClear{width:24px;height:24px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;border-radius:50%;justify-content:center;align-items:center;padding:0;display:inline-flex;position:absolute;top:50%;right:4px;transform:translateY(-50%)}
.cbms-searchClear:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}
@media (hover:hover){.cbms-searchClear:hover{background:var(--dsw-alias-interactive-bg-hover);outline:none}}
.cbms-searchRow .cbms-search:focus-within{border-color:#0000}
.cbms-searchRow .cbms-search input{padding:0;font-size:12px;line-height:normal}
@media (pointer:coarse){.cbms-searchRow .cbms-search input{font-size:16px}}
.cbms-searchRow .cbms-search input::placeholder{color:var(--dsw-alias-label-caption)}
.cbms-groups:not([hidden]){min-height:0;overflow-x:hidden;overflow-y:auto}
.cbms-option{box-sizing:border-box;width:auto;min-width:100%;min-height:34px;color:inherit;text-align:left;cursor:pointer;background:0 0;border:none;border-radius:var(--dsw-radius-md);outline:none;align-items:center;gap:6px;padding:5px 7px;display:flex}
.cbms-modelOption{max-width:100%}
.cbms-option:focus-visible,.cbms-optionActive:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
@media (hover:hover){.cbms-option:not(.cbms-modelOption):hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}
.cbms-selected{background:0 0}
.cbms-option:disabled{color:var(--dsw-alias-label-dimmed);cursor:default}
.cbms-optionCopy{align-items:center;gap:6px;min-width:0;flex:1;display:flex}
.cbms-modelName{color:inherit;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:400;line-height:18px;overflow:hidden}
.cbms-tag{flex:none;border:0.5px solid;border-radius:4px;padding:0 5px;font-size:11px;line-height:16px;font-weight:400}
.cbms-credits{color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap;flex:none;font-size:12px;line-height:18px;font-weight:400}
.cbms-creditsFree{color:var(--dsw-alias-state-success-primary)}
.cbms-creditsPromo{color:var(--dsw-alias-state-business-primary)}
.cbms-check{color:var(--dsw-alias-label-primary);flex:0 0 14px;place-items:center;display:grid}
.cbms-check svg{width:14px;height:14px}
.cbms-cell{box-sizing:border-box;width:auto;min-width:100%;height:34px;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;background:0 0;border:none;border-radius:var(--dsw-radius-md);align-items:center;gap:6px;padding:0 8px;font-size:13px;line-height:20px;display:flex}
.cbms-cell:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
@media (hover:hover){.cbms-cell:hover{background:var(--dsw-alias-interactive-bg-hover)}}
.cbms-cellLabel{white-space:nowrap;flex:none}
.cbms-cellValue{text-overflow:ellipsis;white-space:nowrap;text-align:right;min-width:0;color:var(--dsw-alias-label-tertiary);flex:auto;overflow:hidden}
.cbms-cellChevron{width:12px;height:12px;color:var(--dsw-alias-label-tertiary);flex:none}
.cbms-tip{color:inherit;max-width:480px;flex-direction:column;gap:4px;display:flex}
.cbms-tipNameRow{align-items:baseline;gap:8px;min-width:0;display:flex;white-space:nowrap;overflow:hidden}
.cbms-tipName{font-weight:500;text-overflow:ellipsis;flex:0 1 auto;overflow:hidden}
.cbms-tipId{opacity:.65;font-size:12px;text-overflow:ellipsis;flex:0 1 auto;overflow:hidden}
.cbms-tipTags{flex-wrap:wrap;gap:4px;display:flex;max-width:280px}
.cbms-tipDesc{opacity:.85;font-size:12px;line-height:18px;max-width:280px}
.cbms-tipPromo{opacity:.85;font-size:12px;line-height:18px;border-top:1px solid color-mix(in srgb, currentColor 25%, transparent);padding-top:6px;max-width:280px}
`
