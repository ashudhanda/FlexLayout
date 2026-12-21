import { Attributes } from "./Attributes";
import { DockLocation } from "./DockLocation";
import { DropInfo } from "./DropInfo";
import { Orientation } from "./Orientation";
import { Rect } from "./Rect";
import { IDraggable } from "./IDraggable";
import { IJsonBorderNode, IJsonTabGroupNode, IJsonRowNode, IJsonTabNode, IJsonTabSetNode } from "./IJsonModel";
import { Model } from "./Model";
import { ModelLayout } from "./ModelLayout";
import type { TabNode } from "./TabNode";
import type { TabSetNode } from "./TabSetNode";

export abstract class Node {
    /** @internal */
    protected model: Model;
    /** @internal */
    protected attributes: Record<string, any>;
    /** @internal */
    protected parent?: Node;
    /** @internal */
    protected children: Node[];
    /** @internal */
    protected rect: Rect;
    /** @internal */
    protected path: string;
    /** @internal */
    protected listeners: Map<string, (params: any) => void>;

    /** @internal */
    protected constructor(_model: Model) {
        this.model = _model;
        this.attributes = {};
        this.children = [];
        this.rect = Rect.empty();
        this.listeners = new Map();
        this.path = "";
    }

    /**
     * The node's id: the explicit `id` attribute from the model JSON, or a
     * generated unique id when the JSON did not provide one.
     */
    getId() {
        let id = this.attributes.id;
        if (id !== undefined) {
            return id as string;
        }

        id = this.model.nextUniqueId();
        this.setId(id);

        return id as string;
    }

    /** The {@link Model} this node belongs to. */
    getModel() {
        return this.model;
    }

    /** The node type string ("row", "tabset", "tab", "border" or "tabgroup"). */
    getType() {
        return this.attributes.type as string;
    }

    /** The parent node, or undefined for the root row of a layout. */
    getParent() {
        return this.parent;
    }

    /** The child nodes; empty for leaf nodes such as tabs. */
    getChildren() {
        return this.children;
    }

    /** The node's current on-screen bounds, assigned during layout. */
    getRect() {
        return this.rect;
    }

    /** The node's tree path (e.g. "/ts1"), assigned by `setPaths`. */
    getPath() {
        return this.path;
    }

    /**
     * True only if every descendant allows closing (a node whose close button
     * is disabled makes the whole subtree uncloseable).
     */
    isCloseable(visitedLayouts?: Set<string>) {
        for (let i = 0; i < this.children.length; i++) {
            const child = this.children[i];
            if (!child.isCloseable(visitedLayouts)) {
                return false;
            }
        }
        return true;
    }

    /**
     * True only if every descendant may be moved into a popout window
     * (a node that opts out of floating keeps the whole subtree docked).
     */
    isAllowedInWindow(visitedLayouts?: Set<string>) {
        for (let i = 0; i < this.children.length; i++) {
            const child = this.children[i];
            if (!child.isAllowedInWindow(visitedLayouts)) {
                return false;
            }
        }
        return true;
    }

    /**
     * The orientation this node's children are split along. The root takes the
     * model's root orientation; every other node flips its parent's orientation.
     */
    getOrientation(): Orientation {
        if (this.parent === undefined) {
            return this.model.isRootOrientationVertical() ? Orientation.VERT : Orientation.HORZ;
        } else {
            return Orientation.flip(this.parent.getOrientation());
        }
    }

    /** The id of the layout (main or sub-layout) that contains this node. */
    getLayoutId(): string {
        return this.getLayout().getLayoutId();
    }

    /** @internal */
    getLayout(): ModelLayout {
        if (this.parent) {
            return this.parent.getLayout();
        }
        return this.model.getMainLayout();
    }

    /** The React ref of the {@link Layout} component rendering this node. */
    getLayoutRef() {
        return this.getLayout().getController()!.getLayoutRef();
    }

    /**
     * Get the browser window that this node is currently rendered in.
     * This is the main window for nodes in the main layout and the popout window
     * for nodes rendered inside a popout. Returns undefined before the layout has
     * been mounted.
     */
    getWindow(): Window | undefined {
        return this.getLayout().getWindow();
    }

    /**
     * Get the document that this node is currently rendered in (the document of
     * the main window or of a popout window). Returns undefined before the layout
     * has been mounted.
     */
    getDocument(): Document | undefined {
        return this.getWindow()?.document;
    }

    /**
     * Registers a listener for a node lifecycle event ("save", "resize",
     * "visibility" or "close"). Replaces any listener previously set for the
     * same event.
     */
    setEventListener(event: NodeEventType, callback: (params: any) => void) {
        this.listeners.set(event, callback);
    }

    /** Removes the listener previously registered for the given event. */
    removeEventListener(event: NodeEventType) {
        this.listeners.delete(event);
    }

    /** Serialize this node (and its subtree) back to model JSON. */
    abstract toJson(): IJsonRowNode | IJsonBorderNode | IJsonTabSetNode | IJsonTabGroupNode | IJsonTabNode | undefined;

    /** @internal */
    setId(id: string) {
        this.attributes.id = id;
    }

    /** @internal */
    fireEvent(event: NodeEventType, params: any) {
        if (this.listeners.has(event)) {
            this.listeners.get(event)!(params);
        }
    }

    /** @internal */
    getAttr(name: string) {
        let val = this.attributes[name];

        if (val === undefined) {
            const modelName = this.getAttributeDefinitions().getModelName(name);
            if (modelName !== undefined) {
                val = this.model.getAttribute(modelName);
            }
        }

        return val;
    }

    /**
     * Returns the value of the named attribute as set on this node, without falling back to the
     * global model attribute. For an inherited attribute this is undefined unless the node
     * overrides it, which can be used to detect an override.
     */
    getAttributeOwn(name: string) {
        return this.attributes[name];
    }

    /** @internal */
    forEachNode(fn: (node: Node, level: number) => void, level: number) {
        fn(this, level);
        level++;
        for (const node of this.children) {
            node.forEachNode(fn, level);
        }
    }

    /** @internal */
    setPaths(path: string) {
        this.path = path;

        let i = 0;

        for (const node of this.children) {
            let newPath = path;
            if (node.getType() === "row") {
                newPath += "/r" + i;
            } else if (node.getType() === "tabset") {
                newPath += "/ts" + i;
            } else if (node.getType() === "tab") {
                newPath += "/t" + i;
            } else if (node.getType() === "tabgroup") {
                newPath += "/g" + i;
            }

            node.path = newPath;

            node.setPaths(newPath);
            i++;
        }
    }

    /** @internal */
    setParent(parent: Node) {
        this.parent = parent;
    }

    /** @internal */
    setRect(rect: Rect) {
        this.rect = rect;
    }

    /** @internal */
    setPath(path: string) {
        this.path = path;
    }

    /** @internal */
    setWeight(weight: number) {
        this.attributes.weight = weight;
    }

    /** @internal */
    setSelected(index: number) {
        this.attributes.selected = index;
    }

    /** @internal */
    findDropTargetNode(layoutId: string, dragNode: Node & IDraggable, x: number, y: number, excludeCenter: boolean = false): DropInfo | undefined {
        let rtn: DropInfo | undefined;
        if (this.rect.contains(x, y)) {
            if (this.model.getMaximizedTabset(layoutId) !== undefined) {
                rtn = this.model.getMaximizedTabset(layoutId)!.canDrop(dragNode, x, y, excludeCenter);
            } else {
                rtn = this.canDrop(dragNode, x, y, excludeCenter);
                if (rtn === undefined) {
                    if (this.children.length !== 0) {
                        for (const child of this.children) {
                            rtn = child.findDropTargetNode(layoutId, dragNode, x, y, excludeCenter);
                            if (rtn !== undefined) {
                                break;
                            }
                        }
                    }
                }
            }
        }

        return rtn;
    }

    /** @internal */
    canDrop(_dragNode: Node & IDraggable, _x: number, _y: number, _excludeCenter: boolean = false): DropInfo | undefined {
        return undefined;
    }

    /** @internal */
    canDockInto(dragNode: Node & IDraggable, dropInfo: DropInfo | undefined): boolean {
        if (dropInfo != null) {
            if (dropInfo.location === DockLocation.CENTER && dropInfo.node.isEnableDrop() === false) {
                return false;
            }

            // prevent tabset with enableClose set to false docking into another tabset
            if (dropInfo.location === DockLocation.CENTER && dragNode.getType() === "tabset" && (dragNode as TabSetNode).isEnableClose() === false) {
                return false;
            }

            // a pinned tab may only be reordered within its own tabset's tabstrip
            // (the parent check allows external drags of tabs with pinned in their json)
            if (dragNode.getType() === "tab" && (dragNode as TabNode).isPinned() === true && dragNode.getParent() !== undefined) {
                if (dropInfo.node !== dragNode.getParent() || dropInfo.location !== DockLocation.CENTER) {
                    return false;
                }
            }

            // prevent a tabset/row containing pinned tabs merging into another tabset (its pinned
            // tabs would leave their tabset); edge/split docks keep the tabset intact so remain allowed
            if (dropInfo.location === DockLocation.CENTER && dragNode.getType() !== "tab" && containsPinnedTab(dragNode)) {
                return false;
            }

            if (dropInfo.location !== DockLocation.CENTER && dropInfo.node.isEnableDivide() === false) {
                return false;
            }

            // finally check model callback to check if drop allowed
            if (this.model.getOnAllowDrop()) {
                return (this.model.getOnAllowDrop() as (dragNode: Node, dropInfo: DropInfo) => boolean)(dragNode, dropInfo);
            }
        }
        return true;
    }

    /** @internal */
    removeChild(childNode: Node) {
        const pos = this.children.indexOf(childNode);
        if (pos !== -1) {
            this.children.splice(pos, 1);
        }
        return pos;
    }

    /** @internal */
    addChild(childNode: Node, pos?: number) {
        if (pos == null || Number.isNaN(pos)) {
            // a NaN position (e.g. a NaN drop index) would splice at 0 while
            // reporting NaN to the caller: append, like an omitted position
            this.children.push(childNode);
            pos = this.children.length - 1;
        } else {
            // normalize to a real index: fractional truncates, out-of-range
            // clamps, negative counts from the end (as splice did)
            pos = Math.floor(pos);
            pos = pos < 0 ? Math.max(0, this.children.length + pos) : Math.min(pos, this.children.length);
            this.children.splice(pos, 0, childNode);
        }
        childNode.parent = this;
        return pos;
    }

    /** @internal */
    removeAll() {
        this.children = [];
    }

    /** @internal */
    isEnableDivide() {
        return true;
    }

    // implemented by subclasses
    /** @internal */
    abstract updateAttrs(json: any): void;
    /** @internal */
    abstract getAttributeDefinitions(): Attributes;
}

export type NodeEventType = "save" | "resize" | "visibility" | "close";

/** @internal */
function containsPinnedTab(node: Node): boolean {
    if (node.getType() === "tab") {
        return (node as TabNode).isPinned() === true;
    }
    return node.getChildren().some(containsPinnedTab);
}
