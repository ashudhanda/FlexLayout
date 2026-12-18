import { TabSetNode } from "./TabSetNode";
import { BorderNode } from "./BorderNode";
import { RowNode } from "./RowNode";
import { TabGroupNode } from "./TabGroupNode";
import type { Node } from "./Node";

/**
 * Normalize a flat selected-tab index: it must be an integer in [-1, tabCount - 1]
 * (-1 = no tab selected). A fractional, out-of-range or non-finite index (from
 * hand-edited JSON or a bad action payload) selects no tab at all when used as
 * an array index, leaving the tabset/border showing nothing.
 * @internal
 */
export function normalizeSelectedIndex(selected: number, tabCount: number, invalidFallback: number): number {
    if (tabCount <= 0) {
        return -1;
    }
    if (!Number.isFinite(selected)) {
        return invalidFallback;
    }
    const floored = Math.floor(selected);
    if (floored < 0) {
        return -1;
    }
    return Math.min(floored, tabCount - 1);
}

/** @internal */
export function adjustSelectedIndexAfterInsert(parent: TabSetNode | BorderNode | TabGroupNode, insertedIndex: number, count: number = 1) {
    // a group's children do not drive its container's selection (the container uses a flat tab
    // index), so inserts into a group never shift the container's selected index
    if (parent instanceof TabGroupNode) {
        return;
    }
    // shift the selected index when tabs are inserted at or before it, so the same tab stays selected
    const selectedIndex = parent.getSelected();
    if (count > 0 && selectedIndex !== -1 && insertedIndex <= selectedIndex) {
        parent.setSelected(selectedIndex + count);
    }
}

/** number of flat (visible) tabs a tabset/border child contributes @internal */
export function visibleTabCount(child: Node): number {
    if (child instanceof TabGroupNode) {
        return child.isOpened() ? child.getChildren().length : 0;
    }
    return child.getType() === "tab" ? 1 : 0;
}

/**
 * Adjust a tabset/border selection after `removedFlatCount` visible tabs starting
 * at flat index `removedFlatStart` were removed: the selection follows the tab,
 * not the numeric index, so deleting an unselected tab never changes which tab
 * is selected. If the selected tab itself was removed, the tab that took its
 * place (or the new last tab) becomes selected.
 * @internal
 */
export function adjustSelectedAfterFlatRemoval(container: TabSetNode | BorderNode, removedFlatStart: number, removedFlatCount: number) {
    const selected = container.getSelected();
    if (selected === -1 || removedFlatCount <= 0 || removedFlatStart < 0) {
        container.repairSelected();
        return;
    }
    if (selected >= removedFlatStart + removedFlatCount) {
        container.setSelected(selected - removedFlatCount);
    } else if (selected >= removedFlatStart) {
        const tabs = container.getTabNodes();
        container.setSelected(tabs.length === 0 ? -1 : Math.min(removedFlatStart, tabs.length - 1));
    } else {
        container.repairSelected();
    }
}

/** @internal */
export function adjustSelectedIndex(parent: TabSetNode | BorderNode | RowNode | TabGroupNode, removedNode: Node, removedChildIndex: number) {
    if (parent instanceof TabGroupNode) {
        // a tab leaving a group: repair the containing tabset's flat selection
        parent.getTabContainer().repairSelected();
        return;
    }
    if (parent instanceof TabSetNode || parent instanceof BorderNode) {
        // `selected` is a flat visible-tab index, but removedChildIndex indexes
        // parent.children (tabs and groups): convert to the flat range the removed
        // child occupied. Children before removedChildIndex are unchanged by the
        // removal, so their visible counts give the flat start.
        let flatStart = 0;
        const children = parent.getChildren();
        for (let i = 0; i < removedChildIndex && i < children.length; i++) {
            flatStart += visibleTabCount(children[i]);
        }
        adjustSelectedAfterFlatRemoval(parent, flatStart, visibleTabCount(removedNode));
    }
}

/**
 * Generate a random UUID (v4) for internal node ids.
 * Uses the native `crypto.randomUUID()` (a single call) where available and falls
 * back to a manual `crypto.getRandomValues()` construction otherwise; the
 * fallback is v4-shaped but not guaranteed to be a strict RFC 4122 UUID.
 * @internal
 */
export function randomUUID(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        // @ts-expect-error - the [1e7] + ... template relies on array-to-string coercion
        return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    }
    // no crypto at all (non-secure context / old environment): the getRandomValues
    // fallback above would throw a ReferenceError on the bare `crypto` reference,
    // so fall back to a Math.random-based v4-shaped id instead (not cryptographically random)
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}
