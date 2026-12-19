// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
import { findChatBox } from './vision.js';
self.onmessage = ({ data }) => {
    self.postMessage(findChatBox(data.image, data.preset, data.scales, data.nearX));
};
