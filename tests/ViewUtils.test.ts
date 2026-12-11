// @vitest-environment node
import { Actions, IJsonModel, Model, TabNode } from "../src";
import { ModelLayout } from "../src/model/ModelLayout";
import { canDockToLayout, domId, findParentLayout, handleRenameTextBoxKeyDown, hasModifier, IKeyEventLike, toAriaKeyShortcuts } from "../src/view/Utils";

describe("domId", () => {
    it("replaces whitespace so the id is usable as an aria reference", () => {
        expect(domId("flexlayout-tab-", "My Tab")).equal("flexlayout-tab-My_Tab");
        expect(domId("prefix-", "no-space")).equal("prefix-no-space");
    });
});

describe("toAriaKeyShortcuts", () => {
    it("capitalizes every modifier to its aria-keyshortcuts token", () => {
        expect(toAriaKeyShortcuts("ctrl+x")).equal("Control+x");
        expect(toAriaKeyShortcuts("shift+x")).equal("Shift+x");
        expect(toAriaKeyShortcuts("alt+x")).equal("Alt+x");
        expect(toAriaKeyShortcuts("meta+x")).equal("Meta+x");
        expect(toAriaKeyShortcuts("ctrl+shift+alt+meta+x")).equal("Control+Shift+Alt+Meta+x");
    });

    it("is case-insensitive on the modifiers and leaves the key alone", () => {
        expect(toAriaKeyShortcuts("CTRL+X")).equal("Control+X");
        expect(toAriaKeyShortcuts("ctrl+ArrowLeft")).equal("Control+ArrowLeft");
    });

    it("passes through specs without modifiers and undefined", () => {
        expect(toAriaKeyShortcuts("F2")).equal("F2");
        expect(toAriaKeyShortcuts(undefined)).equal(undefined);
    });
});

describe("hasModifier", () => {
    const ev = (mods: Partial<IKeyEventLike> = {}): IKeyEventLike => ({ key: "x", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

    it("is false when no modifier is held", () => {
        expect(hasModifier(ev())).equal(false);
    });

    it("is true when any modifier is held", () => {
        expect(hasModifier(ev({ ctrlKey: true }))).equal(true);
        expect(hasModifier(ev({ shiftKey: true }))).equal(true);
        expect(hasModifier(ev({ altKey: true }))).equal(true);
        expect(hasModifier(ev({ metaKey: true }))).equal(true);
        expect(hasModifier(ev({ ctrlKey: true, metaKey: true }))).equal(true);
    });
});

describe("canDockToLayout / findParentLayout", () => {
    // a "tab" sublayout L1 hosted by a tab, a window popout, a float popout and a plain tab that
    // is not allowed in a window
    const makeModel = (): Model => {
        const model = Model.fromJson({
            global: { tabEnablePopout: true },
            layout: {
                type: "row",
                children: [
                    {
                        type: "tabset",
                        children: [
                            { type: "tab", id: "tHost", name: "Host", subLayoutId: "L1" },
                            { type: "tab", id: "t0", name: "A", enablePopout: false },
                            { type: "tab", id: "t1", name: "B" },
                        ],
                    },
                ],
            },
            subLayouts: {
                L1: { type: "tab", layout: { type: "row", children: [{ type: "tabset", children: [{ type: "tab", id: "tIn", name: "in" }] }] } },
            },
        } as IJsonModel);
        model.doAction(Actions.popoutTab("t1", "window"));
        model.doAction(Actions.popoutTab("t0", "float"));
        return model;
    };

    let model: Model;
    let tab: (id: string) => TabNode;

    beforeEach(() => {
        model = makeModel();
        // findParentLayout and canDockToLayout read the model through the layout's controller,
        // which is normally only attached by the view layer
        for (const layout of model.getLayouts().values()) {
            layout.setController({ getModel: () => model } as any);
        }
        tab = (id) => model.getNodeById(id) as TabNode;
    });

    const layoutOfType = (type: string): ModelLayout => Array.from(model.getLayouts().values()).find((l) => l.getType() === type && !l.isMainLayout())!;

    it("findParentLayout locates the hosting layout of a tab sublayout", () => {
        const subLayout = model.getLayouts().get("L1")!;
        const parent = findParentLayout(subLayout);
        expect(parent?.isMainLayout()).equal(true);
        // no tab hosts the main or window/float layouts
        expect(findParentLayout(model.getLayouts().get(Model.MAIN_LAYOUT_ID)!)).equal(undefined);
        expect(findParentLayout(layoutOfType("window"))).equal(undefined);
        expect(findParentLayout(layoutOfType("float"))).equal(undefined);
    });

    it("a window layout only accepts nodes allowed in a window", () => {
        const windowLayout = layoutOfType("window");
        expect(canDockToLayout(tab("t1"), windowLayout)).equal(true);
        expect(canDockToLayout(tab("t0"), windowLayout)).equal(false); // enablePopout: false
    });

    it("a float layout accepts anything", () => {
        expect(canDockToLayout(tab("t0"), layoutOfType("float"))).equal(true);
        expect(canDockToLayout(tab("t1"), layoutOfType("float"))).equal(true);
    });

    it("a tab sublayout rejects hosting tabs that carry their own sublayout", () => {
        const subLayout = model.getLayouts().get("L1")!;
        // a tab with its own subLayoutId cannot be docked into another sublayout
        expect(canDockToLayout(tab("tHost"), subLayout)).equal(false);
        // but a plain tab can
        expect(canDockToLayout(tab("t1"), subLayout)).equal(true);
    });

    it("a tab sublayout rejects a row of tabs that contains a sublayout tab", () => {
        const subLayout = model.getLayouts().get("L1")!;
        // the main root row hosts the sublayout tab tHost, so it cannot be docked into a sublayout
        expect(canDockToLayout(model.getRootRow()!, subLayout)).equal(false);
        // a float's plain row (no sublayout tabs) can be docked into a sublayout
        expect(canDockToLayout(layoutOfType("float").getRootRow()!, subLayout)).equal(true);
    });

    it("rejects unknown layout types", () => {
        const bogus = layoutOfType("float");
        bogus.setType("bogus" as any);
        expect(canDockToLayout(tab("t1"), bogus)).equal(false);
    });
});

describe("handleRenameTextBoxKeyDown", () => {
    const makeTab = () => {
        const model = Model.fromJson({
            global: {},
            layout: { type: "row", children: [{ type: "tabset", id: "ts", children: [{ type: "tab", id: "t1", name: "Old", component: "c" }] }] },
        } as IJsonModel);
        return model.getNodeById("t1") as TabNode;
    };
    const keyEvent = (code: string, value: string) => ({ code, target: { value } }) as unknown as React.KeyboardEvent<HTMLInputElement>;
    const fakeController = () => {
        const dispatched: any[] = [];
        let editing: any = "t1";
        return {
            controller: {
                setEditingTab: (tab: any) => {
                    editing = tab;
                },
                doAction: (action: any) => {
                    dispatched.push(action);
                },
                isEditing: () => editing !== undefined,
            } as any,
            dispatched,
        };
    };

    it("commits a changed name, trimmed", () => {
        const { controller, dispatched } = fakeController();
        handleRenameTextBoxKeyDown(keyEvent("Enter", "  New Name  "), controller, makeTab(), null);
        expect(dispatched).toHaveLength(1);
        expect(dispatched[0].type).toBe(Actions.RENAME_TAB);
        expect(dispatched[0].data.text).toBe("New Name");
    });

    it("ignores a blank name and still ends the edit", () => {
        const { controller, dispatched } = fakeController();
        handleRenameTextBoxKeyDown(keyEvent("Enter", "   "), controller, makeTab(), null);
        expect(dispatched).toHaveLength(0);
        expect(controller.isEditing()).toBe(false);
    });

    it("ignores an unchanged name (no no-op undo step)", () => {
        const { controller, dispatched } = fakeController();
        handleRenameTextBoxKeyDown(keyEvent("NumpadEnter", "Old"), controller, makeTab(), null);
        expect(dispatched).toHaveLength(0);
    });

    it("Escape cancels without renaming", () => {
        const { controller, dispatched } = fakeController();
        handleRenameTextBoxKeyDown(keyEvent("Escape", "New Name"), controller, makeTab(), null);
        expect(dispatched).toHaveLength(0);
        expect(controller.isEditing()).toBe(false);
    });
});
