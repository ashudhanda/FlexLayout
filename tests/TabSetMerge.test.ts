// @vitest-environment node
import { describe, expect, it } from "vitest";
import { Actions, DockLocation, IJsonModel, Model, TabSetNode } from "../src";

/** every tab id in the serialized layout, in tree order */
function collectTabIds(node: any, out: string[] = []): string[] {
    if (node.type === "tab") {
        out.push(node.id);
    }
    (node.children || []).forEach((c: any) => collectTabIds(c, out));
    return out;
}

const tab = (id: string) => ({ type: "tab", id, name: id, component: "c" });

describe("merging a row/tabset into a tabset (CENTER)", () => {
    it("merging a row keeps each tab exactly once", () => {
        const model = Model.fromJson({
            global: {},
            layout: {
                type: "row",
                children: [
                    { type: "tabset", id: "ts-a", children: [tab("a1")] },
                    {
                        type: "row",
                        id: "row-b",
                        children: [
                            { type: "tabset", id: "ts-b1", children: [tab("b1"), tab("b2")] },
                            { type: "tabset", id: "ts-b2", children: [tab("b3")] },
                        ],
                    },
                ],
            },
        } as IJsonModel);
        model.doAction(Actions.moveNode("row-b", "ts-a", DockLocation.CENTER, -1));

        const json = model.toJson() as any;
        const ids = collectTabIds(json.layout);
        expect(ids.sort()).toEqual(["a1", "b1", "b2", "b3"]);
        // the merged row is gone: a single tabset holds all four tabs
        expect(json.layout.children).toHaveLength(1);
        expect(json.layout.children[0].id).toBe("ts-a");
        // round-trips without duplicating tabs
        const round = Model.fromJson(JSON.parse(JSON.stringify(json)));
        expect(collectTabIds((round.toJson() as any).layout).sort()).toEqual(["a1", "b1", "b2", "b3"]);
    });

    it("merging a row preserves its tab groups instead of flattening them", () => {
        const model = Model.fromJson({
            global: {},
            layout: {
                type: "row",
                children: [
                    { type: "tabset", id: "ts-a", children: [tab("a1")] },
                    {
                        type: "row",
                        id: "row-b",
                        children: [
                            {
                                type: "tabset",
                                id: "ts-b1",
                                children: [
                                    {
                                        type: "tabgroup",
                                        id: "g1",
                                        name: "G1",
                                        children: [tab("b1"), tab("b2")],
                                    },
                                ],
                            },
                            { type: "tabset", id: "ts-b2", children: [tab("b3")] },
                        ],
                    },
                ],
            },
        } as IJsonModel);
        model.doAction(Actions.moveNode("row-b", "ts-a", DockLocation.CENTER, -1));

        const json = model.toJson() as any;
        expect(collectTabIds(json.layout).sort()).toEqual(["a1", "b1", "b2", "b3"]);
        const tsA = json.layout.children[0];
        expect(tsA.children.map((c: any) => c.type)).toContain("tabgroup");
        const group = tsA.children.find((c: any) => c.type === "tabgroup");
        expect(group.id).toBe("g1");
        expect(group.children.map((c: any) => c.id)).toEqual(["b1", "b2"]);
    });

    it("merging the root row into one of its tabsets terminates without duplicating tabs", () => {
        const model = Model.fromJson({
            global: {},
            layout: {
                type: "row",
                children: [
                    { type: "tabset", id: "ts-a", children: [tab("a1")] },
                    { type: "tabset", id: "ts-b", children: [tab("b1"), tab("b2")] },
                ],
            },
        } as IJsonModel);
        // the root row has no parent, so it is never detached: the old code re-visited the
        // tabs as they landed in the target and looped until the process ran out of memory
        model.doAction(Actions.moveNode(model.getRootRow()!.getId(), "ts-a", DockLocation.CENTER, -1));

        const json = model.toJson() as any;
        expect(collectTabIds(json.layout).sort()).toEqual(["a1", "b1", "b2"]);
        expect(json.layout.children).toHaveLength(1);
    });

    it("merging a tabset detaches its children from the source tabset", () => {
        const model = Model.fromJson({
            global: {},
            layout: {
                type: "row",
                children: [
                    { type: "tabset", id: "ts-a", children: [tab("a1")] },
                    { type: "tabset", id: "ts-b", children: [tab("b1"), tab("b2"), tab("b3")] },
                ],
            },
        } as IJsonModel);
        const source = model.getNodeById("ts-b") as TabSetNode;
        model.doAction(Actions.moveNode("ts-b", "ts-a", DockLocation.CENTER, -1));

        const json = model.toJson() as any;
        expect(collectTabIds(json.layout).sort()).toEqual(["a1", "b1", "b2", "b3"]);
        // the (now orphaned) source tabset no longer lists the moved tabs
        expect(source.getChildren()).toHaveLength(0);
    });

    it("merging after the selected tab keeps it selected when a group precedes it", () => {
        const model = Model.fromJson({
            global: {},
            layout: {
                type: "row",
                children: [
                    {
                        type: "tabset",
                        id: "ts-a",
                        selected: 3,
                        children: [{ type: "tabgroup", id: "g1", name: "G", children: [tab("a1"), tab("a2"), tab("a3")] }, tab("a4")],
                    },
                    { type: "tabset", id: "ts-b", children: [tab("b1")] },
                ],
            },
        } as IJsonModel);
        // insert position 2 is after a4 in child terms, but a4's flat selected index
        // is 3: shifting the selection by the child insert position selected b1 instead
        model.doAction(Actions.moveNode("ts-b", "ts-a", DockLocation.CENTER, 2));
        const tsA = model.getNodeById("ts-a") as TabSetNode;
        expect(tsA.getSelectedNode()?.getId()).toBe("a4");
    });
});
