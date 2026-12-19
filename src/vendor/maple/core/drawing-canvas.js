// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
export function createDrawingCanvas(width, height) {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    if (typeof OffscreenCanvas === 'function') {
        try {
            return new OffscreenCanvas(safeWidth, safeHeight);
        }
        catch { /* fall through to a document canvas */ }
    }
    if (typeof document === 'undefined')
        throw new Error('2D canvas is unavailable');
    const canvas = document.createElement('canvas');
    canvas.width = safeWidth;
    canvas.height = safeHeight;
    return canvas;
}
export function getDrawingContext2d(canvas, options) {
    const context = canvas.getContext('2d', options);
    if (!context)
        throw new Error('2D canvas is unavailable');
    return context;
}
