/** Unknown frames break confirmation; two consecutive observations change the state. */
export class Episode {
  active = false
  private count = 0
  private last = 0
  update(seen: boolean | null, now: number): boolean {
    if (now - this.last > 2500) this.count = 0
    this.last = now
    if (seen === null || seen === this.active) { this.count = 0; return false }
    if (++this.count < 2) return false
    this.active = seen
    this.count = 0
    return seen
  }
}

export class LieEpisode {
  private lastSeen: number | null = null
  update(seen: boolean, now: number): boolean {
    if (!seen) return false
    const fresh = this.lastSeen === null || now - this.lastSeen >= 5000
    this.lastSeen = now
    return fresh
  }
}
