// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ICloseType } from "../src";
import { Attribute } from "../src/model/Attributes";
import { BorderNode } from "../src/model/BorderNode";
import { Model } from "../src/model/Model";
import { TabNode } from "../src/model/TabNode";
import { TabSetNode } from "../src/model/TabSetNode";

const attrByName = (attrs: Attribute[], name: string) => attrs.find((a) => a.name === name)!;

describe("Attribute.setValues", () => {
    const global = Model.getGlobalAttributeDefinitions().getAttributes();

    it("declares the possible values for the enum-like global attributes", () => {
        const closeType = attrByName(global, "tabCloseType");
        expect(closeType.getValues()).toEqual([
            { value: ICloseType.Visible, label: "Visible" },
            { value: ICloseType.Always, label: "Always" },
            { value: ICloseType.Selected, label: "Selected" },
        ]);

        const tabLocation = attrByName(global, "tabSetTabLocation");
        expect(tabLocation.getValues()).toEqual([
            { value: "top", label: "Top" },
            { value: "bottom", label: "Bottom" },
        ]);

        const leftBorderDirection = attrByName(global, "borderLeftTabDirection");
        expect(leftBorderDirection.getValues()).toEqual([
            { value: "up", label: "Up" },
            { value: "down", label: "Down" },
        ]);
    });

    it("declares the possible values for the border type", () => {
        const borderType = attrByName(BorderNode.getAttributeDefinitions().getAttributes(), "borderType");
        expect(borderType.getValues()).toEqual([
            { value: "split", label: "Split" },
            { value: "overlay", label: "Overlay" },
        ]);
    });

    it("resolves inherited attributes to the paired global attribute's values", () => {
        const tab = TabNode.getAttributeDefinitions().getAttributes();
        const tabSet = TabSetNode.getAttributeDefinitions().getAttributes();
        expect(attrByName(tab, "closeType").getValues()).toEqual(attrByName(global, "tabCloseType").getValues());
        expect(attrByName(tabSet, "tabLocation").getValues()).toEqual(attrByName(global, "tabSetTabLocation").getValues());
    });

    it("returns undefined for attributes without declared values", () => {
        expect(attrByName(global, "tabEnableClose").getValues()).toBeUndefined();
        expect(attrByName(TabNode.getAttributeDefinitions().getAttributes(), "name").getValues()).toBeUndefined();
    });

    it("auto-labels plain values", () => {
        const attr = new Attribute("x", undefined, undefined);
        attr.setValues(["alpha", "beta-gamma", 42, true]);
        expect(attr.getValues()).toEqual([
            { value: "alpha", label: "Alpha" },
            { value: "beta-gamma", label: "Beta-gamma" },
            { value: 42, label: "42" },
            { value: true, label: "true" },
        ]);
    });

    it("honours explicit labels and defaults the label to the value for objects", () => {
        const attr = new Attribute("x", undefined, undefined);
        attr.setValues([{ value: 1, label: "One" }, { value: 2 }, { value: "top" }]);
        expect(attr.getValues()).toEqual([
            { value: 1, label: "One" },
            { value: 2, label: "2" },
            { value: "top", label: "top" },
        ]);
    });
});

describe("Attributes value validation", () => {
    const modelWith = (tabset: any, tab: any = {}) =>
        Model.fromJson({
            global: {},
            layout: { type: "row", children: [{ type: "tabset", id: "ts1", ...tabset, children: [{ type: "tab", id: "t1", name: "One", ...tab }] }] },
        } as any);

    it("falls back to the default for a wrong-typed boolean from json", () => {
        const model = modelWith({}, { enableClose: "false" });
        const tab = model.getNodeById("t1") as TabNode;
        // the string "false" is truthy: it must not reach the model as a boolean attribute
        expect(typeof tab.isEnableClose()).toBe("boolean");
        expect(tab.isEnableClose()).toBe(true);
    });

    it("falls back to the default for a non-numeric weight from json", () => {
        const model = modelWith({ weight: "abc" });
        const tabset = model.getNodeById("ts1") as TabSetNode;
        expect(Number.isFinite(tabset.getWeight())).toBe(true);
    });

    it("rejects an enum value outside the declared values", () => {
        const model = modelWith({ tabLocation: "diagonal" });
        const tabset = model.getNodeById("ts1") as TabSetNode;
        // rejected: falls back to the inherited global default instead of the bad value
        expect(tabset.getAttr("tabLocation")).toBe("top");
    });

    it("ignores a wrong-typed update, keeping the current value", () => {
        const model = modelWith({}, { enableClose: false });
        const tab = model.getNodeById("t1") as TabNode;
        tab.updateAttrs({ enableClose: "yes" } as any);
        expect(tab.isEnableClose()).toBe(false);
    });

    it("still accepts correctly typed values", () => {
        const model = modelWith({ weight: 42 }, { enableClose: false });
        expect((model.getNodeById("ts1") as TabSetNode).getWeight()).toBe(42);
        expect((model.getNodeById("t1") as TabNode).isEnableClose()).toBe(false);
    });
});
