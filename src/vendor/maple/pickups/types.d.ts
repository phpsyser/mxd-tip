export declare const pickupGapReasons: readonly ["capture", "location", "overflow", "unreadable", "ambiguous", "ocr-wait"];
export type PickupGapReason = typeof pickupGapReasons[number];
export type Pickup = {
    readonly kind: 'mesos';
    readonly amount: number;
} | {
    readonly kind: 'item';
    readonly name: string;
    readonly quantity: number | null;
    readonly truncated: boolean;
};
export type PickupEvent = Pickup & {
    readonly sequence: number;
    readonly capturedAt: number;
    readonly namePending?: boolean;
};
export interface PickupIconRef {
    preset: 'mxdc' | 'gcw';
    id: number;
}
export interface PickupCatalogItem extends PickupIconRef {
    sellPrice: number | null;
}
export interface CatalogFailure {
    stage: 'map-search' | 'map-drops' | 'item-search' | 'icon';
    reason: 'http' | 'timeout' | 'network' | 'invalid-data' | 'incomplete-page' | 'decode';
    httpStatus?: number;
    attempts?: number;
}
export interface PickupIconError extends PickupIconRef {
    failure: CatalogFailure;
}
export interface PickupCatalogMatch {
    correctionEvidence?: 'map-drop' | 'session-exact';
    queries?: {
        source: 'map' | 'original' | 'corrected' | 'fragment';
        query: string;
        pages: number;
        ids: number[];
        outcome: 'complete' | 'empty' | 'page-limit' | 'invalid-rows' | 'failed';
    }[];
    name: string | null;
    exact?: boolean;
    shortNameVerified?: boolean;
    item?: PickupCatalogItem;
    candidate?: PickupCatalogItem;
    displayIcon?: PickupIconRef;
    candidateIds?: number[];
    iconComparison?: 'identical' | 'different' | 'unavailable';
    failure?: CatalogFailure;
    status?: 'matched' | 'map-confirmed' | 'verified-alias' | 'needs-glyph' | 'ambiguous' | 'not-found' | 'lookup-failed';
}
export interface ShortStackView {
    sourceAt: number;
    cells: Uint8Array;
    nameText?: string;
}
export interface PickupCatalog {
    mapItems?(map: string): Promise<readonly {
        id: number;
        name: string;
        sellPrice?: number | null;
    }[]>;
    singlePrefixDrops?(prefix: string, map: string): Promise<{
        id: number;
        name: string;
        sellPrice?: number | null;
    }[]>;
    /** Exact and longer names from a complete catalog fragment search. */
    fragmentItems?(fragment: string): Promise<readonly {
        id: number;
        name: string;
    }[]>;
    prefetch(map: string): void;
    singleCandidates?(readings: readonly (readonly string[])[], map: string | null): Promise<{
        id: number;
        name: string;
        sellPrice?: number | null;
    }[]>;
    lookup(name: string, map: string | null, shortStack?: readonly ShortStackView[], verifiedIds?: ReadonlySet<number>): Promise<PickupCatalogMatch>;
}
export interface PickupGap {
    readonly reason: PickupGapReason;
    readonly startedAt: number;
    readonly endedAt: number;
}
export interface PickupIssue {
    id: string;
    sequence: number | null;
    reason: PickupGapReason | 'quantity';
    startedAt: number;
    endedAt: number;
    decidedAt: number;
    attempts: number;
    queueAgeMs?: number;
    item?: string;
    counts?: string[];
    detail?: 'unparsed' | 'name conflict' | 'low confidence' | 'no corroborating view' | 'unit missing' | 'right edge' | 'digits conflict';
}
export interface PickupRepair {
    name: string;
    catalog?: PickupCatalogItem;
    image?: string;
}
export interface PickupSummary {
    readonly version: 1;
    readonly acceptedCount?: number;
    readonly initialized: boolean;
    readonly mesos: number;
    readonly items: readonly {
        readonly name: string;
        readonly namePending?: boolean;
        readonly quantity: number;
        readonly unknownQuantity: number;
        readonly firstAt?: number;
        readonly firstSequence?: number;
        readonly truncated: boolean;
        readonly catalog?: PickupCatalogItem;
        readonly displayIcon?: PickupIconRef;
        readonly repair?: PickupRepair;
        readonly customPrice?: number;
    }[];
    readonly gaps: readonly PickupGap[];
    readonly issues?: readonly PickupIssue[];
}
export type PickupPresetId = 'mxdc' | 'artale' | 'gcw' | 'worlds';
