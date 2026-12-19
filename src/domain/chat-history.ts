import type { ChatMessage } from './types'

// Same ordering, replacement and 5000-row retention as the original chat history.
export const compareChatMessages = (a: ChatMessage, b: ChatMessage) => a.at - b.at || a.order - b.order || (a.id < b.id ? -1 : Number(a.id !== b.id))
function lowerBound(rows: ChatMessage[], key: ChatMessage) {
  let start = 0, end = rows.length
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (compareChatMessages(rows[middle], key) < 0) start = middle + 1
    else end = middle
  }
  return start
}
export class ChatHistory {
  private rows: ChatMessage[] = []
  private byId = new Map<string, ChatMessage>()
  private evictedThrough?: ChatMessage
  isEvicted(row: ChatMessage) { return !!this.evictedThrough && compareChatMessages(row, this.evictedThrough) <= 0 }
  save(row: ChatMessage, replaceId?: string) {
    if (this.isEvicted(row)) return false
    for (const id of [replaceId, row.id]) {
      const prior = id && this.byId.get(id)
      if (prior) { this.rows.splice(lowerBound(this.rows, prior), 1); this.byId.delete(prior.id) }
    }
    const saved = { ...row, text: row.text.slice(0, 1024).replace(/[\uD800-\uDBFF]$/, '') }
    this.rows.splice(lowerBound(this.rows, saved), 0, saved); this.byId.set(saved.id, saved)
    if (this.rows.length > 5000) {
      const oldest = this.rows.shift()!; this.byId.delete(oldest.id); this.evictedThrough = oldest
      if (oldest === saved) return false
    }
    return true
  }
  snapshot() { return this.rows.filter(row => row.status === 'read' && row.text.trim()) }
}
