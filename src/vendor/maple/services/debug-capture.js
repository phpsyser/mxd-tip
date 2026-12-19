// Host adapter: keep bounded local diagnostics; no remote debug reporting.
import { performanceDiagnostics } from './performance-diagnostics.js'
export function debugEvent(domain, event, detail) { performanceDiagnostics.error(domain, event, detail) }
