import * as React from "react";
import { BorderNode, TabGroupNode, Model, ModelLayout, Node, RowNode, TabNode, TabSetNode } from "../src/index";

/** One row in the model explorer tree: a node, a layout, or a grouping header. */
export interface ITreeItem {
    /** Stable row id: a node/layout id, or a synthetic group id ("global", "borders", "layout", "sublayouts", "sublayout:<id>"). */
    id: string;
    /** Text shown in the row, from getNodeLabel/getLayoutLabel (or the group name for headers). */
    label: string;
    /** Whether clicking the row selects it; group headers (Borders, Layout, Sublayouts) are expand-only. */
    selectable: boolean;
    /** The model node this row represents, if any (absent for group headers and the Global row). */
    node?: Node;
    /** The sublayout this row represents, if any (only set on "sublayout:<id>" rows). */
    layout?: ModelLayout;
    /** Child rows, rendered indented one level deeper when the row is expanded. */
    children?: ITreeItem[];
}

/** Display label for a model node in the explorer tree: the tab/tabset/group name, "Row" for rows, "Border: <location>" for borders, or the node type as a fallback. Unnamed tabs show "[Unnamed Tab]". */
export const getNodeLabel = (node: Node): string => {
    if (node instanceof TabNode) {
        return node.getName() ?? "[Unnamed Tab]";
    }
    if (node instanceof TabSetNode) {
        return node.getName() ?? "TabSet";
    }
    if (node instanceof RowNode) {
        return "Row";
    }
    if (node instanceof BorderNode) {
        return "Border: " + node.getLocation().getName();
    }
    if (node instanceof TabGroupNode) {
        return "Group: " + node.getName();
    }
    return node.getType();
};

/** Display label for a sublayout in the explorer tree: "<type> (<name>)" when named, otherwise "<type> (<layout id>)". */
export const getLayoutLabel = (layout: ModelLayout): string => {
    const name = layout.getName();
    return layout.getType() + " (" + (name ?? layout.getLayoutId()) + ")";
};

const toTreeItem = (node: Node): ITreeItem => {
    return {
        id: node.getId(),
        label: getNodeLabel(node),
        selectable: true,
        node,
        children: node.getChildren().map((child) => toTreeItem(child)),
    };
};

/**
 * Builds the explorer tree: a "Global" row for the model attributes, a "Borders" group
 * (one row per border with its tabs), the "Layout" group holding the main layout tree,
 * and a "Sublayouts" group (one row per sublayout) when the model has any. Group headers
 * are expand-only; node rows are selectable. The main layout row is omitted when the
 * model has no root row.
 */
export const buildTreeItems = (model: Model): ITreeItem[] => {
    const items: ITreeItem[] = [];

    items.push({ id: "global", label: "Global", selectable: true });

    const borderItems: ITreeItem[] = model
        .getBorderSet()
        .getBorders()
        .map((border) => toTreeItem(border));
    items.push({ id: "borders", label: "Borders", selectable: false, children: borderItems });

    const root = model.getRootRow();
    if (root) {
        items.push({ id: "layout", label: "Layout", selectable: false, children: [toTreeItem(root)] });
    }

    const subLayoutItems: ITreeItem[] = [];
    for (const [layoutId, layout] of model.getLayouts()) {
        if (layoutId === Model.MAIN_LAYOUT_ID) {
            continue;
        }
        const subRoot = layout.getRootRow();
        if (subRoot) {
            subLayoutItems.push({ id: "sublayout:" + layoutId, label: getLayoutLabel(layout), selectable: true, layout, children: [toTreeItem(subRoot)] });
        }
    }
    if (subLayoutItems.length > 0) {
        items.push({ id: "sublayouts", label: "Sublayouts", selectable: false, children: subLayoutItems });
    }
    return items;
};

/**
 * Ids of the tree rows that must be expanded to reveal a node: for a border node/tab just
 * the "borders" branch, otherwise the node's parent chain plus the layout branch it
 * belongs to ("layout" for the main layout, "sublayout:<id>" under "sublayouts" for a
 * sublayout). Returns [] when the id is not in the model.
 */
export const getAncestorIds = (model: Model, nodeId: string): string[] => {
    const node = model.getNodeById(nodeId);
    if (node === undefined) {
        return [];
    }
    if (node instanceof BorderNode) {
        return ["borders"];
    }
    const ids: string[] = [];
    let parent = node.getParent();
    while (parent !== undefined) {
        ids.push(parent.getId());
        if (parent instanceof BorderNode) {
            ids.push("borders");
            return ids;
        }
        parent = parent.getParent();
    }
    const layoutId = node.getLayout().getLayoutId();
    if (layoutId === Model.MAIN_LAYOUT_ID) {
        ids.push("layout");
    } else {
        ids.push("sublayout:" + layoutId, "sublayouts");
    }
    return ids;
};

export interface IModelTreeProps {
    model: Model;
    selectedId: string;
    onSelect: (id: string) => void;
    /** when set, expands the tree so the node with this id becomes visible (e.g. from "Show in Explorer") */
    revealId?: string | null;
}

export function ModelTree({ model, selectedId, onSelect, revealId }: IModelTreeProps) {
    const items = buildTreeItems(model);

    const [expanded, setExpanded] = React.useState<Set<string>>(() => new Set<string>());

    const toggle = (id: string) => {
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    // reveal the requested node by expanding its ancestors; tracked in a ref so repeated reveals
    // of the same id (or a user collapsing a branch afterwards) do not fight the user's toggles
    const revealed = React.useRef<string | null>(null);
    React.useEffect(() => {
        if (revealId == null || revealId === revealed.current) {
            return;
        }
        revealed.current = revealId;
        setExpanded((prev) => {
            const next = new Set(prev);
            for (const id of getAncestorIds(model, revealId)) {
                next.add(id);
            }
            return next;
        });
    }, [model, revealId]);

    // keep the selected row in view (e.g. when selected via "Show in Explorer"); keyed on the
    // expanded set too because the reveal effect above only materialises the row on the render
    // after the one that changed selectedId. useLayoutEffect so the scroll applies before paint.
    // nearest-scroll so the tree container scrolls without moving the page/layout around.
    const treeRef = React.useRef<HTMLDivElement>(null);
    React.useLayoutEffect(() => {
        treeRef.current?.querySelector(".attrs-tree-row.selected")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [selectedId, expanded]);

    return (
        <div ref={treeRef} className="attrs-tree">
            {items.map((item) => (
                <TreeRow key={item.id} item={item} depth={0} selectedId={selectedId} expanded={expanded} onToggle={toggle} onSelect={onSelect} />
            ))}
        </div>
    );
}

interface ITreeRowProps {
    item: ITreeItem;
    depth: number;
    selectedId: string;
    expanded: Set<string>;
    onToggle: (id: string) => void;
    onSelect: (id: string) => void;
}

const TreeRow = ({ item, depth, selectedId, expanded, onToggle, onSelect }: ITreeRowProps) => {
    const hasChildren = item.children !== undefined && item.children.length > 0;
    const isExpanded = expanded.has(item.id);
    const isSelected = item.selectable && selectedId === item.id;

    return (
        <div>
            <div
                className={"attrs-tree-row" + (isSelected ? " selected" : "") + (item.selectable ? " selectable" : "")}
                style={{ paddingLeft: 6 + depth * 14 }}
                title={item.node ? item.node.getType() + ": " + item.node.getPath() : item.layout ? item.layout.getPath() : undefined}
                onClick={() => {
                    if (hasChildren) {
                        onToggle(item.id);
                    }
                    if (item.selectable) {
                        onSelect(item.id);
                    }
                }}
            >
                <span className={"attrs-tree-caret" + (hasChildren ? "" : " empty")}>{hasChildren ? (isExpanded ? "\u25BE" : "\u25B8") : ""}</span>
                <span className="attrs-tree-label">{item.label}</span>
            </div>
            {hasChildren &&
                isExpanded &&
                item.children!.map((child) => <TreeRow key={child.id} item={child} depth={depth + 1} selectedId={selectedId} expanded={expanded} onToggle={onToggle} onSelect={onSelect} />)}
        </div>
    );
};
