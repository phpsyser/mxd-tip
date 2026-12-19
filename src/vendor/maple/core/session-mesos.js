// Source: fj.need.run, retrieved 2026-12-19. Generated from published source maps.
// Counts source-time intervals once, including intervals covered later by a bag reading.
export class SessionMesos {
    carried = 0;
    carriedMs = 0;
    seen = false;
    floor = -Infinity;
    first = null;
    last = null;
    closedBalances = [];
    amount = 0;
    duration = 0;
    coins = [];
    spans = [];
    sequence = 0;
    updatedAt = null;
    get delta() { return this.seen ? this.carried + this.amount : null; }
    get durationMs() { return this.carriedMs + this.duration; }
    get balanceIntervals() {
        return this.first && this.last ? [...this.closedBalances, { first: this.first, last: this.last }] : this.closedBalances.slice();
    }
    segment(at) {
        this.carried += this.amount;
        this.carriedMs += this.duration;
        this.amount = this.duration = 0;
        if (this.first && this.last)
            this.closedBalances.push({ first: this.first, last: this.last });
        this.first = this.last = null;
        this.coins.length = this.spans.length = 0;
        this.floor = at;
    }
    pickup(at, value, sequence) {
        if (!Number.isFinite(at) || at < this.floor || !Number.isSafeInteger(value) || value <= 0 || sequence <= this.sequence)
            return;
        this.sequence = sequence;
        this.acceptedPickup(at, value);
    }
    // The pickup ledger has already admitted this unique event (possibly out of order).
    acceptedPickup(at, value) {
        if (!Number.isFinite(at) || at < this.floor || !Number.isSafeInteger(value) || value <= 0)
            return;
        this.seen = true;
        if (this.first && this.last && at > this.first.at && at <= this.last.at)
            return;
        this.amount += value;
        if (!this.last || at > this.last.at)
            this.coins.push({ at, value });
    }
    balance(at, value) {
        if (!Number.isFinite(at) || at < this.floor || !Number.isSafeInteger(value) || value < 0 || this.last && at <= this.last.at)
            return;
        this.first ??= { at, value };
        const previous = this.last ?? this.first;
        this.amount += value - previous.value;
        let kept = 0;
        for (const coin of this.coins) {
            if (coin.at > at)
                this.coins[kept++] = coin;
            else if (coin.at > this.first.at)
                this.amount -= coin.value;
        }
        this.coins.length = kept;
        this.last = { at, value };
        this.cover(previous.at, at);
    }
    cover(start, end) {
        if (!Number.isFinite(start) || !Number.isFinite(end) || end < this.floor || end < start)
            return;
        start = Math.max(this.floor, start);
        this.seen = true;
        this.updatedAt = Math.max(this.updatedAt ?? end, end);
        const tail = this.spans.at(-1);
        if (tail && start >= tail.start && start <= tail.end) {
            this.duration += Math.max(0, end - tail.end);
            tail.end = Math.max(tail.end, end);
            return;
        }
        // A delayed balance can bridge multiple pickup intervals, including time with the bag closed.
        let i = this.spans.length;
        while (i && this.spans[i - 1].start > end)
            i--;
        const finish = i;
        while (i && this.spans[i - 1].end >= start) {
            const span = this.spans[--i];
            start = Math.min(start, span.start);
            end = Math.max(end, span.end);
            this.duration -= span.end - span.start;
        }
        this.spans.splice(i, finish - i, { start, end });
        this.duration += end - start;
    }
}
