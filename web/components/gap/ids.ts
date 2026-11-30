/**
 * The id of one token's panel in one window's tabs, once the tabs mount (components/gap/TokenTabs.tsx). A link to
 * /gap-index#<this id> opens that token's tab and scrolls to it, as the lead figure's link does (LeadGap.tsx). Kept
 * apart from the tabs, a client module, so a server component can build the same id.
 */
export const gapPanelId = (windowId: string, tab: string) => `gap-panel-${windowId}-${tab}`;
