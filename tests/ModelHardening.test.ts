// @vitest-environment node
import { Actions, DockLocation, Model, TabNode, TabSetNode } from "../src";

const baseJson: any = {
    global: {},
    layout: {
        type: "row",
        id: "root",
        children: [
            {
                type: "row",
                id: "innerRow",
                children: [
                    { type: "tabset", id: "tsA", children: [{ type: "tab", id: "a1", name: "A1" }] },
                    { type: "tabset", id: "tsB", children: [{ type: "tab", id: "b1", name: "B1" }] },
                ],
            },
            { type: "tabset", id: "tsC", children: [{ type: "tab", id: "c1", name: "C1" }] },
        ],
    },
};

describe("model hardening", () => {
    it("splitter size falls back to default after setSplitterSize(undefined)", () => {
        const model = Model.fromJson(baseJson);
        model.setSplitterSize(20);
        expect(model.getSplitterSize()).equal(20);
        model.setSplitterSize(undefined);
        expect(model.getSplitterSize()).equal(8);
        model.setSplitterSize(Number.NaN);
        expect(model.getSplitterSize()).equal(8);
    });

    it("borders load tolerates invalid and duplicate locations", () => {
        const model = Model.fromJson({
            global: {},
            borders: [
                { type: "border", location: "left", children: [{ type: "tab", id: "l1", name: "L1" }] },
                { type: "border", location: "left", children: [{ type: "tab", id: "l2", name: "L2" }] },
                { type: "border", location: "center", children: [{ type: "tab", id: "x1", name: "X1" }] },
                { type: "border", location: "nowhere", children: [] },
                null,
            ],
            layout: baseJson.layout,
        } as any);
        const borders = model.getBorderSet().getBorders();
        expect(borders.length).equal(1);
        expect(borders[0].getLocation().getName()).equal("left");
        expect(model.getBorderSet().getBorderMap().size).equal(1);
        expect(model.getNodeById("l1")).toBeDefined();
    });

    it("borders load tolerates non-array borders and non-array children", () => {
        const model = Model.fromJson({ global: {}, borders: "nope", layout: baseJson.layout } as any);
        expect(model.getBorderSet().getBorders().length).equal(0);
        const model2 = Model.fromJson({
            global: {},
            borders: [{ type: "border", location: "top", children: { type: "tab" } }],
            layout: baseJson.layout,
        } as any);
        expect(model2.getBorderSet().getBorders().length).equal(1);
        expect(model2.getBorderSet().getBorders()[0].getChildren().length).equal(0);
    });

    it("addChild clamps NaN and fractional positions", () => {
        const model = Model.fromJson(baseJson);
        const ts = model.getNodeById("tsA") as TabSetNode;
        const t1 = new TabNode(model, { type: "tab", id: "n1", name: "N1" } as any, true);
        const posNaN = ts.addChild(t1, Number.NaN);
        expect(posNaN).equal(1); // appended after a1
        expect(ts.getChildren().map((c) => c.getId())).toEqual(["a1", "n1"]);
        const t2 = new TabNode(model, { type: "tab", id: "n2", name: "N2" } as any, true);
        const posFrac = ts.addChild(t2, 0.7);
        expect(posFrac).equal(0);
        expect(ts.getChildren().map((c) => c.getId())).toEqual(["n2", "a1", "n1"]);
    });

    it("moveNode with NaN index appends instead of inserting at 0", () => {
        const model = Model.fromJson(baseJson);
        model.doAction(Actions.moveNode("c1", "tsA", DockLocation.CENTER, Number.NaN));
        const ts = model.getNodeById("tsA") as TabSetNode;
        expect(ts.getChildren().map((c) => c.getId())).toEqual(["a1", "c1"]);
    });

    it("cyclic subLayoutId does not overflow isCloseable/isAllowedInWindow", () => {
        const model = Model.fromJson({
            global: {},
            layout: { type: "row", children: [{ type: "tabset", id: "tsMain", children: [{ type: "tab", id: "host", name: "H", subLayoutId: "sub1", enablePopout: true }] }] },
            subLayouts: {
                sub1: {
                    type: "tab",
                    layout: { type: "row", children: [{ type: "tabset", id: "tsSub", children: [{ type: "tab", id: "inner", name: "I", subLayoutId: "sub1", enablePopout: true }] }] },
                },
            },
        } as any);
        const host = model.getNodeById("host") as TabNode;
        expect(host.isCloseable()).equal(true);
        expect(host.isAllowedInWindow()).equal(true);
    });

    it("cyclic subLayoutId still reports a non-closeable inner tab", () => {
        const model = Model.fromJson({
            global: {},
            layout: { type: "row", children: [{ type: "tabset", id: "tsMain", children: [{ type: "tab", id: "host", name: "H", subLayoutId: "sub1" }] }] },
            subLayouts: {
                sub1: {
                    type: "tab",
                    layout: { type: "row", children: [{ type: "tabset", id: "tsSub", children: [{ type: "tab", id: "inner", name: "I", subLayoutId: "sub1", enableClose: false }] }] },
                },
            },
        } as any);
        expect((model.getNodeById("host") as TabNode).isCloseable()).equal(false);
    });

    it("moving an ancestor row of the maximized tabset clears the maximized pointer", () => {
        const model = Model.fromJson(baseJson);
        model.doAction(Actions.maximizeToggle("tsA"));
        expect(model.getMaximizedTabset()?.getId()).equal("tsA");
        // pop out tsC into its own layout, then move the inner row (ancestor of tsA) there
        model.doAction(Actions.popoutTabset("tsC", "window" as any));
        const popoutId = [...model.getLayouts().keys()].find((k) => k !== Model.MAIN_LAYOUT_ID)!;
        const popoutTs = model.getFirstTabSet(model.getLayouts().get(popoutId)!.getRootRow() as any)!;
        model.doAction(Actions.moveNode("innerRow", popoutTs.getId(), DockLocation.CENTER, -1));
        expect(model.getMaximizedTabset()).equal(undefined);
    });

    it("empty tab groups from json are pruned and do not block deleteTabset", () => {
        const model = Model.fromJson({
            global: {},
            layout: {
                type: "row",
                children: [
                    {
                        type: "tabset",
                        id: "tsG",
                        children: [
                            { type: "tabgroup", id: "gEmpty", name: "E", children: [] },
                            { type: "tab", id: "g1", name: "G1" },
                        ],
                    },
                    { type: "tabset", id: "tsH", children: [{ type: "tab", id: "h1", name: "H1" }] },
                ],
            },
        } as any);
        const ts = model.getNodeById("tsG") as TabSetNode;
        expect(ts.getChildren().map((c) => c.getId())).toEqual(["g1"]);
        model.doAction(Actions.deleteTabset("tsG"));
        expect(model.getNodeById("tsG")).equal(undefined);
    });

    it("missing layout in json loads as an empty usable model", () => {
        const model = Model.fromJson({ global: {} } as any);
        expect(model.getRootRow()).toBeDefined();
        expect(model.getFirstTabSet()).toBeDefined();
        const model2 = Model.fromJson({
            global: {},
            layout: { type: "row", children: [{ type: "tabset", id: "tsM", children: [{ type: "tab", id: "m1", name: "M1", subLayoutId: "subBad" }] }] },
            subLayouts: { subBad: { type: "tab" } },
        } as any);
        expect(model2.getLayouts().get("subBad")!.getRootRow()).toBeDefined();
    });
});
