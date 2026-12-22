/* Sync the app shell, not the document, to a mobile keyboard/toolbar. */
(() => {
    'use strict';
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const narrow = matchMedia('(max-width: 768px), (pointer: coarse) and (max-width: 960px)');
    const messages = document.getElementById('messages');
    let height = 0, pending = 0;
    function nearEnd() {
        return messages.scrollHeight - messages.clientHeight - messages.scrollTop < 36;
    }
    function keepEditorFieldInView() {
        const input = document.activeElement;
        if (!input?.matches('input:not([type=hidden]), textarea, [contenteditable=true]')) return;
        const scroller = input.closest('.mg-scroll, .press-sheet-body, .bp-body, .mp-profile-content, .settings-overlay-inner');
        if (!scroller) return;
        const viewportBox = scroller.getBoundingClientRect();
        const fieldBox = input.getBoundingClientRect();
        // Keep the focused field above the sticky save row when the keyboard appears.
        const lower = Math.min(viewportBox.bottom, height) - 8;
        const header = scroller.querySelector('.settings-overlay-header');
        const upper = Math.max(viewportBox.top, header?.getBoundingClientRect().bottom || 0) + 8;
        const shift = fieldBox.bottom > lower ? fieldBox.bottom - lower :
                      fieldBox.top < upper ? fieldBox.top - upper : 0;
        if (shift) scroller.scrollTop += shift;
    }
    function syncViewport() {
        pending = 0;
        if (!narrow.matches || (viewport && viewport.scale > 1.02)) {
            if (height) root.style.removeProperty('--mesht-window');
            height = 0;
            return;
        }
        const next = Math.round(viewport?.height || window.innerHeight);
        if (!next || height === next) return;
        // A genuine user at the end follows the last message. Do not send a reader back to the end.
        const pinned = nearEnd();
        const top = messages.scrollTop;
        root.style.setProperty('--mesht-window', next + 'px');
        height = next;
        messages.scrollTo({top: pinned ? messages.scrollHeight : top, behavior: 'instant'});
        requestAnimationFrame(keepEditorFieldInView);
    }
    function scheduleViewport() { if (!pending) pending = requestAnimationFrame(syncViewport); }
    viewport?.addEventListener('resize', scheduleViewport);
    window.addEventListener('resize', scheduleViewport);
    window.addEventListener('pageshow', scheduleViewport);
    narrow.addEventListener('change', scheduleViewport);
    syncViewport();

    const opened = new Map();
    function focusable(dialog) {
        return [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, a[href], [tabindex]:not([tabindex="-1"])')]
            .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    }
    function open(dialog, close, preferred) {
        if (!opened.has(dialog)) opened.set(dialog, {previous: document.activeElement, close});
        requestAnimationFrame(() => {
            if (!opened.has(dialog)) return;
            (dialog.querySelector(preferred) || focusable(dialog)[0])?.focus({preventScroll:true});
        });
    }
    function closed(dialog, backup) {
        const previous = opened.get(dialog)?.previous;
        opened.delete(dialog);
        if (previous?.getClientRects().length) previous.focus({preventScroll:true});
        else backup?.focus({preventScroll:true});
    }
    document.addEventListener('keydown', event => {
        if (event.defaultPrevented || document.querySelector('dialog:modal')) return;
        const entry = [...opened].reverse().find(([dialog]) => dialog.getClientRects().length);
        if (!entry) return;
        const [dialog, state] = entry;
        if (event.key === 'Escape') {
            event.preventDefault(); event.stopImmediatePropagation(); state.close();
        } else if (event.key === 'Tab') {
            const tabs = focusable(dialog);
            const first = tabs[0], last = tabs.at(-1), active = document.activeElement;
            if (first && (!dialog.contains(active) || (event.shiftKey ? active === first : active === last))) {
                event.preventDefault(); (event.shiftKey ? last : first).focus();
            }
        }
    }, true);
    window.MeshtMobile = Object.freeze({open, closed});
})();
