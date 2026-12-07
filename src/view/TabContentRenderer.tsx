import * as React from "react";
import { ErrorBoundary } from "./ErrorBoundary";
import { I18nLabel } from "./I18nLabel";
import { LayoutController, LayoutInternal } from "./layout/LayoutInternal";
import { TabNode } from "../model/TabNode";
import { CLASSES } from "./CSSClassNames";

/** props for {@link TabContentRenderer}; the memo comparator re-renders only when the tab is visible and a revision changed */
export interface ITabContentRenderProps {
    /** layout controller used to render the tab's component or sub-layout */
    controller: LayoutController;
    /** the tab whose content is rendered */
    tabNode: TabNode;
    /** id of the window (main or popout) the tab is currently shown in */
    windowId: string;
    /** false for hidden tabs, whose content stays mounted but skips re-rendering */
    visible: boolean;
    /** incremented whenever the whole layout must redraw */
    fullRedrawRevision: number;
    /** new object identity whenever the parent tabset must redraw */
    parentRedrawRevision: object;
}

/**
 * @internal renders a tab's content inside an error boundary: the factory component for
 * component tabs, or the tab's sublayout for sublayout tabs (a dangling subLayoutId with
 * no matching layout renders nothing instead of throwing). Memoized so a tab only
 * re-renders when it is visible and the full-redraw or parent-redraw revision changed;
 * hidden tabs stay mounted but skip re-rendering.
 */
export const TabContentRenderer = React.memo(({ controller, tabNode }: ITabContentRenderProps) => {
    let content;
    if (tabNode.getComponent()) {
        content = controller.getFactory()(tabNode);
    } else if (tabNode.getSubLayoutId()) {
        const model = tabNode.getModel();
        const subLayout = model.getLayouts().get(tabNode.getSubLayoutId()!);
        // a dangling subLayoutId (e.g. hand-edited JSON, or a layout removed without
        // clearing the tab) has no layout to render: show nothing instead of
        // throwing on undefined, which would unmount the whole layout
        if (subLayout) {
            content = (
                <div className={controller.getClassName(CLASSES.FLEXLAYOUT__TAB_LAYOUT_CONTAINER)}>
                    <LayoutInternal {...controller.getProps()} layoutId={tabNode.getSubLayoutId()} path={tabNode.getPath() + subLayout.getPath()} mainLayoutController={controller.getMainController()} />;
                </div>
            );
        }
    }
    return (
        <ErrorBoundary message={controller.i18nName(I18nLabel.Error_rendering_component)} retryText={controller.i18nName(I18nLabel.Error_rendering_component_retry)}>
            {content}
        </ErrorBoundary>
    );
}, arePropsEqual);

TabContentRenderer.displayName = "TabContentRenderer"; // name in react dev tools

/**
 * Memo comparator for {@link TabContentRenderer}. Re-renders only when the tab is visible
 * and something that could change its output changed: the window it is shown in, the
 * layout-wide or parent revision, the node instance (fromJson replaces node instances),
 * or its sub-layout assignment.
 */
function arePropsEqual(prevProps: ITabContentRenderProps, nextProps: ITabContentRenderProps) {
    const reRender =
        nextProps.visible &&
        (prevProps.windowId !== nextProps.windowId ||
            prevProps.fullRedrawRevision !== nextProps.fullRedrawRevision ||
            prevProps.parentRedrawRevision !== nextProps.parentRedrawRevision ||
            prevProps.tabNode !== nextProps.tabNode || // node instance replaced (fromJson with a previous model)
            prevProps.tabNode.getSubLayoutId() !== nextProps.tabNode.getSubLayoutId()); // sub-layout assignment changed
    return !reRender;
}
