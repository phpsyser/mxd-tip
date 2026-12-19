// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export function constrainJourneyRange(range, bounds) {
    const fullSpan = bounds.max - bounds.min;
    if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || fullSpan <= 0)
        return bounds;
    const span = Math.min(fullSpan, Math.max(Math.min(60, fullSpan), Math.abs(range.max - range.min)));
    const center = (range.min + range.max) / 2;
    const min = Math.max(bounds.min, Math.min(center - span / 2, bounds.max - span));
    return { min, max: min + span };
}
export function zoomJourneyRange(range, bounds, factor, anchor = 0.5) {
    const position = Math.max(0, Math.min(1, anchor));
    const span = Math.min(bounds.max - bounds.min, Math.max(60, (range.max - range.min) * factor));
    const value = range.min + (range.max - range.min) * position;
    return constrainJourneyRange({ min: value - span * position, max: value + span * (1 - position) }, bounds);
}
export function createJourneyNavigation(options) {
    let cleanup = () => { };
    return {
        cursor: {
            drag: { x: true, y: false, dist: 8, setScale: false },
            bind: {
                mousedown: (_u, _target, handler) => (event) => {
                    if (options.mode() === 'select' && event.button === 0)
                        return handler(event);
                    return null;
                },
                dblclick: () => (event) => {
                    event.preventDefault();
                    options.reset();
                    return null;
                },
            },
        },
        plugin: {
            hooks: {
                setSelect: (u) => {
                    if (u.select.width >= 8) {
                        options.change({ min: u.posToVal(u.select.left, 'x'), max: u.posToVal(u.select.left + u.select.width, 'x') });
                    }
                    u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
                },
                init: (u) => {
                    const over = u.over;
                    const pointers = new Map();
                    let press = null;
                    let gesture = null;
                    const startGesture = () => {
                        const positions = [...pointers.values()];
                        const rect = over.getBoundingClientRect();
                        gesture = positions.length ? {
                            range: options.range(),
                            center: positions.reduce((sum, x) => sum + x, 0) / positions.length,
                            distance: positions.length > 1 ? Math.max(1, Math.abs(positions[1] - positions[0])) : 0,
                            width: Math.max(1, rect.width),
                            left: rect.left,
                        } : null;
                    };
                    const pointerDown = (event) => {
                        if (event.button !== 0)
                            return;
                        if (press)
                            press.multi = true;
                        else
                            press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, multi: false };
                        options.interacting(true);
                        if (event.pointerType === 'mouse' && options.mode() !== 'pan')
                            return;
                        if (event.pointerType === 'mouse')
                            event.preventDefault();
                        if (pointers.size >= 2)
                            return;
                        pointers.set(event.pointerId, event.clientX);
                        over.setPointerCapture(event.pointerId);
                        startGesture();
                    };
                    const pointerMove = (event) => {
                        if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 8)
                            press.moved = true;
                        if (!pointers.has(event.pointerId) || !gesture)
                            return;
                        pointers.set(event.pointerId, event.clientX);
                        const positions = [...pointers.values()];
                        const center = positions.reduce((sum, x) => sum + x, 0) / positions.length;
                        const initialSpan = gesture.range.max - gesture.range.min;
                        const distance = positions.length > 1 ? Math.max(1, Math.abs(positions[1] - positions[0])) : 0;
                        const fullSpan = options.bounds().max - options.bounds().min;
                        const span = Math.min(fullSpan, Math.max(Math.min(60, fullSpan), distance && gesture.distance ? initialSpan * gesture.distance / distance : initialSpan));
                        const anchor = gesture.range.min + (gesture.center - gesture.left) / gesture.width * initialSpan;
                        const min = anchor - (center - gesture.left) / gesture.width * span;
                        options.change({ min, max: min + span });
                    };
                    const pointerUp = (event) => {
                        const completed = press?.id === event.pointerId ? press : null;
                        if (completed)
                            press = null;
                        pointers.delete(event.pointerId);
                        if (over.hasPointerCapture(event.pointerId))
                            over.releasePointerCapture(event.pointerId);
                        startGesture();
                        if (!pointers.size)
                            options.interacting(false);
                        if (completed && event.type === 'pointerup' && !completed.moved && !completed.multi
                            && Math.hypot(event.clientX - completed.x, event.clientY - completed.y) < 8) {
                            const rect = over.getBoundingClientRect();
                            const left = event.clientX - rect.left;
                            const top = event.clientY - rect.top;
                            if (left >= 0 && left <= rect.width && top >= 0 && top <= rect.height)
                                options.tap?.(u, left, top);
                        }
                    };
                    const wheel = (event) => {
                        if (options.wheelZoom?.() !== 'always' && !event.ctrlKey && !event.metaKey)
                            return;
                        event.preventDefault();
                        const rect = over.getBoundingClientRect();
                        const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
                        options.change(zoomJourneyRange(options.range(), options.bounds(), Math.exp(Math.max(-1, Math.min(1, pixels * 0.005))), (event.clientX - rect.left) / rect.width));
                    };
                    over.addEventListener('pointerdown', pointerDown);
                    over.addEventListener('pointermove', pointerMove);
                    over.addEventListener('lostpointercapture', pointerUp);
                    document.addEventListener('pointerup', pointerUp);
                    document.addEventListener('pointercancel', pointerUp);
                    over.addEventListener('wheel', wheel, { passive: false });
                    cleanup = () => {
                        over.removeEventListener('pointerdown', pointerDown);
                        over.removeEventListener('pointermove', pointerMove);
                        over.removeEventListener('lostpointercapture', pointerUp);
                        document.removeEventListener('pointerup', pointerUp);
                        document.removeEventListener('pointercancel', pointerUp);
                        over.removeEventListener('wheel', wheel);
                        options.interacting(false);
                    };
                },
                destroy: () => cleanup(),
            },
        },
    };
}
