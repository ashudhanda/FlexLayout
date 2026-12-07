import * as React from "react";
import { PopoutWindow } from "../PopoutWindow";
import { FloatWindow } from "../FloatWindow";
import { LayoutController, LayoutInternal } from "./LayoutInternal";

/** @internal props for {@link FloatingWindowContainer} */
export interface IFloatingWindowContainerProps {
    /** the controller whose model owns the floating layouts */
    controller: LayoutController;
}

/**
 * @internal renders every non-main layout: `window` layouts in a native popout window
 * (when popouts are supported) and `float` layouts as in-document floating panels.
 * Window popouts are numbered in creation order (`<popout name> <n>`) and float panels
 * stack from z-index 2000 upward, one per layout in model order.
 */
export const FloatingWindowContainer = ({ controller }: IFloatingWindowContainerProps) => {
    const floatingLayouts: React.ReactNode[] = [];
    const layouts = controller.getModel().getLayouts();
    let windowPopoutId = 0;
    let floatPopoutZIndex = 2000;
    for (const [layoutId, layout] of layouts) {
        if (!layout.isMainLayout()) {
            if (layout.getType() === "window" && controller.isSupportsPopout()) {
                floatingLayouts.push(
                    <PopoutWindow
                        key={layoutId}
                        controller={controller}
                        layout={layout}
                        title={controller.getPopoutWindowName() + " " + windowPopoutId}
                        url={controller.getPopoutURL() + "?id=" + encodeURIComponent(layoutId)}
                        onCloseLayout={controller.onCloseLayout}
                    >
                        <div className={controller.getProps().popoutClassName}>
                            <LayoutInternal {...controller.getProps()} layoutId={layoutId} path={layout.getPath()} mainLayoutController={controller} />
                        </div>
                    </PopoutWindow>,
                );
                windowPopoutId++;
            } else if (layout.getType() === "float") {
                floatingLayouts.push(
                    <FloatWindow key={layoutId + "float"} controller={controller} layout={layout} zIndex={floatPopoutZIndex} onCloseLayout={controller.onCloseLayout}>
                        <LayoutInternal {...controller.getProps()} layoutId={layoutId} path={layout.getPath()} mainLayoutController={controller} />
                    </FloatWindow>,
                );
                floatPopoutZIndex++;
            }
        }
    }

    return <>{floatingLayouts}</>;
};

FloatingWindowContainer.displayName = "FloatingWindowContainer"; // name in react dev tools
