export function shouldOpenRowActionsAbove(trigger: HTMLElement, actionCount: number): boolean {
    const doc = trigger.ownerDocument;
    const viewport = doc.defaultView;
    if (!viewport) return false;

    const nav = doc.querySelector<HTMLElement>('ms-main-tab-bar');
    let bottom = nav && viewport.getComputedStyle(nav).position === 'fixed'
        ? Math.min(viewport.innerHeight, nav.getBoundingClientRect().top)
        : viewport.innerHeight;
    let top = 0;
    for (let parent = trigger.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
        if (!/^(auto|scroll|hidden|clip)$/.test(viewport.getComputedStyle(parent).overflowY)) continue;
        const bounds = parent.getBoundingClientRect();
        top = Math.max(top, bounds.top);
        bottom = Math.min(bottom, bounds.bottom);
    }

    const anchor = trigger.getBoundingClientRect();
    const below = bottom - anchor.bottom;
    const above = anchor.top - top;
    return below < actionCount * 44 + 18 && above > below;
}
