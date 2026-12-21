import { DockLocation } from "./DockLocation";
import { DropInfo } from "./DropInfo";
import { BorderNode } from "./BorderNode";
import { TabGroupNode } from "./TabGroupNode";
import { IDraggable } from "./IDraggable";
import { Model } from "./Model";
import { Node } from "./Node";

/**
 * The set of border tabsets attached to a model (top/bottom/left/right), keyed by
 * {@link DockLocation} name. Border tabsets can split the layout or overlay it, and
 * auto-hide when empty, depending on their `BorderNode` attributes.
 */
export class BorderSet {
    /** @internal */
    static fromJson(json: any, model: Model) {
        const borderSet = new BorderSet(model);
        if (!Array.isArray(json)) {
            return borderSet;
        }
        const seenLocations = new Set<string>();
        for (const borderJson of json) {
            // skip entries that cannot be a border (null, a non-edge or unknown
            // location, a duplicate location) instead of failing the whole model
            // load: duplicates would also collide on the border_<location> id and
            // leave the map and the list disagreeing about which border is live
            if (borderJson == null || typeof borderJson !== "object") {
                continue;
            }
            const location = borderJson.location;
            if (location !== "top" && location !== "bottom" && location !== "left" && location !== "right") {
                continue;
            }
            if (seenLocations.has(location)) {
                continue;
            }
            seenLocations.add(location);
            const border = BorderNode.fromJson({ ...borderJson, children: BorderSet.sanitizeChildren(borderJson.children) }, model);
            borderSet.borders.push(border);
            borderSet.borderMap.set(border.getLocation(), border);
        }
        return borderSet;
    }

    /** @internal border children from json, with non-array lists and non-object
     * entries dropped (a group child's own list is sanitized the same way) */
    private static sanitizeChildren(children: any): any[] | undefined {
        if (!Array.isArray(children)) {
            return undefined;
        }
        return children
            .filter((child: any) => child != null && typeof child === "object")
            .map((child: any) => (child.type === TabGroupNode.TYPE ? { ...child, children: BorderSet.sanitizeChildren(child.children) } : child));
    }
    /** @internal */
    private borders: BorderNode[];
    /** @internal */
    private borderMap: Map<DockLocation, BorderNode>;

    /** @internal */
    constructor(_model: Model) {
        this.borders = [];
        this.borderMap = new Map<DockLocation, BorderNode>();
    }

    toJson() {
        return this.borders.map((borderNode) => borderNode.toJson());
    }

    /** @internal */
    getBorders() {
        return this.borders;
    }

    /** @internal */
    getBorderMap() {
        return this.borderMap;
    }

    /** @internal */
    forEachNode(fn: (node: Node, level: number) => void) {
        for (const borderNode of this.borders) {
            fn(borderNode, 0);
            for (const node of borderNode.getChildren()) {
                node.forEachNode(fn, 1);
            }
        }
    }

    /** @internal */
    setPaths() {
        for (const borderNode of this.borders) {
            const path = "/border/" + borderNode.getLocation().getName();
            borderNode.setPath(path);
            let i = 0;
            for (const node of borderNode.getChildren()) {
                if (node.getType() === TabGroupNode.TYPE) {
                    node.setPath(path + "/g" + i);
                } else {
                    node.setPath(path + "/t" + i);
                }
                i++;
            }
        }
    }

    /** @internal */
    findDropTargetNode(dragNode: Node & IDraggable, x: number, y: number, excludeCenter: boolean = false): DropInfo | undefined {
        for (const border of this.borders) {
            if (border.isShowing()) {
                const dropInfo = border.canDrop(dragNode, x, y, excludeCenter);
                if (dropInfo !== undefined) {
                    return dropInfo;
                }
            }
        }
        return undefined;
    }
}
