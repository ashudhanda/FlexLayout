import * as React from "react";
import { Actions, Action } from "../model/Actions";
import { Model } from "../model/Model";

/** actions that don't create an undo step by default */
const DEFAULT_IGNORE_ACTION_TYPES = [Actions.SET_ACTIVE_TABSET];

/**
 * Options for the {@link useUndo} hook
 */
export interface IUndoOptions {
    /** maximum number of undo steps to retain, default 100; values below 1 are treated as 1, so undo is never silently disabled */
    maxBufferSize?: number;
    /** action types that should not create an undo step, default [Actions.SET_ACTIVE_TABSET] */
    ignoreActionTypes?: string[];
}

/**
 * The result of the {@link useUndo} hook
 */
export interface IUseUndoResult {
    /** the model to pass to the Layout component */
    model: Model | null;
    /**
     * Replaces the model (e.g. after loading a layout). By default the undo/redo history is
     * cleared; pass `false` as the second argument to keep it (for example for an in-place
     * round-trip of the same model, which should not lose the history).
     */
    setModel: (model: Model, resetHistory?: boolean) => void;
    /** undo the most recent change, if any */
    undo: () => void;
    /** redo the most recently undone change, if any */
    redo: () => void;
    /** true if there is at least one undo step available */
    canUndo: boolean;
    /** true if there is at least one redo step available */
    canRedo: boolean;
    /** the number of undo steps available */
    undoCount: number;
    /** the number of redo steps available */
    redoCount: number;
    /** clear the undo/redo history without replacing the model */
    reset: () => void;
}

/**
 * React hook that encapsulates undo/redo for a FlexLayout {@link Model}. It owns the model state,
 * records an undo snapshot before each model mutation (collapsing an entire drag gesture into a
 * single step), and replaces the model on undo/redo via `Model.fromJson` so mounted tab content
 * is preserved. The model is passed to the Layout component from the returned `model` field.
 *
 * ```javascript
 * const { model, setModel, undo, redo, canUndo, canRedo, undoCount, redoCount } = useUndo(initialModel);
 *
 * <Layout model={model} factory={factory} />
 * <button onClick={undo} disabled={!canUndo}>Undo ({undoCount})</button>
 * <button onClick={redo} disabled={!canRedo}>Redo ({redoCount})</button>
 * ```
 * @param initialModel the initial model (or null if the model is loaded asynchronously), or a
 * function that lazily returns it (evaluated once, like a `useState` initializer)
 * @param options optional configuration
 */
export function useUndo(initialModel?: Model | null | (() => Model | null), options?: IUndoOptions): IUseUndoResult {
    // clamp to at least 1: a maxBufferSize of 0 (or negative) shifted every pushed snapshot
    // straight back out, so undo silently never worked
    const requestedBufferSize = options?.maxBufferSize;
    const maxBufferSize = typeof requestedBufferSize === "number" && Number.isFinite(requestedBufferSize) ? Math.max(1, Math.floor(requestedBufferSize)) : 100;
    const ignoreActionTypes = options?.ignoreActionTypes ?? DEFAULT_IGNORE_ACTION_TYPES;

    const [model, setModelState] = React.useState<Model | null>(() => {
        if (typeof initialModel === "function") {
            return initialModel();
        }
        return initialModel ?? null;
    });
    const [undoCount, setUndoCount] = React.useState(0);
    const [redoCount, setRedoCount] = React.useState(0);

    // keeps the model available to the change listener and undo/redo without stale closures; it is
    // written from the effect below and from setModel/undo/redo (never during render)
    const modelRef = React.useRef<Model | null>(model);

    const undoBuffer = React.useRef<string[]>([]);
    const redoBuffer = React.useRef<string[]>([]);
    // the pre-drag state for a gesture in progress; only the first adjusting action records it so
    // the whole gesture collapses into a single undo step
    const modelBeforeAdjusting = React.useRef<string | null>(null);
    const adjustingType = React.useRef<string | null>(null);
    // the pre-action snapshot of the action currently being applied; kept as an undo
    // step by onAfterAction only if the action changed the model
    const pendingBefore = React.useRef<string | null>(null);

    // record an undo snapshot before each mutation, but only keep it if the action
    // actually changed the model: a no-op action (selecting the already-selected tab,
    // an adjustWeights at a splitter bound) must not create a phantom undo step or
    // clear the redo history
    React.useEffect(() => {
        if (!model) {
            return;
        }
        modelRef.current = model;
        const pushUndo = (snapshot: string) => {
            undoBuffer.current.push(snapshot);
            if (undoBuffer.current.length > maxBufferSize) {
                undoBuffer.current.shift();
            }
            redoBuffer.current = [];
            setUndoCount(undoBuffer.current.length);
            setRedoCount(0);
        };
        const changeListener = {
            onBeforeAction: (action: Action) => {
                if (action.isAdjusting()) {
                    if (modelBeforeAdjusting.current === null) {
                        modelBeforeAdjusting.current = JSON.stringify(modelRef.current!.toJson());
                        adjustingType.current = action.type;
                    }
                    pendingBefore.current = null;
                    return;
                }
                const currentJson = JSON.stringify(modelRef.current!.toJson());
                if (modelBeforeAdjusting.current !== null && action.type !== adjustingType.current) {
                    // the previous gesture ended without a final action (e.g. a splitter
                    // drag cancelled by pointercancel): record the gesture as its own
                    // undo step instead of folding it into this unrelated action's step
                    if (currentJson !== modelBeforeAdjusting.current) {
                        pushUndo(modelBeforeAdjusting.current);
                    }
                    modelBeforeAdjusting.current = null;
                    adjustingType.current = null;
                }
                pendingBefore.current = modelBeforeAdjusting.current ?? currentJson;
            },
            onAfterAction: (action: Action) => {
                if (action.isAdjusting()) {
                    return;
                }
                const before = pendingBefore.current;
                pendingBefore.current = null;
                modelBeforeAdjusting.current = null;
                adjustingType.current = null;
                if (before === null || ignoreActionTypes.includes(action.type)) {
                    return;
                }
                if (JSON.stringify(modelRef.current!.toJson()) !== before) {
                    pushUndo(before);
                }
            },
        };
        model.addChangeListener(changeListener);
        return () => {
            model.removeChangeListener(changeListener);
        };
    }, [model, maxBufferSize, ignoreActionTypes]);

    const setModel = React.useCallback((m: Model, resetHistory = true) => {
        modelRef.current = m;
        setModelState(m);
        // gesture state belongs to the previous model instance: a pre-drag snapshot
        // captured from it must never become an undo step of the new model
        modelBeforeAdjusting.current = null;
        adjustingType.current = null;
        pendingBefore.current = null;
        if (resetHistory) {
            undoBuffer.current = [];
            redoBuffer.current = [];
            setUndoCount(0);
            setRedoCount(0);
        }
    }, []);

    // swap the current model for the one serialized at the top of `from`, pushing the
    // current model onto `pushTo` so the step can be reversed (undo pops from the undo
    // buffer and pushes to redo; redo does the mirror image)
    const restore = React.useCallback((from: string[], pushTo: string[]) => {
        const current = modelRef.current;
        if (!current) {
            return;
        }
        const json = from.pop();
        if (json === undefined) {
            return;
        }
        pushTo.push(JSON.stringify(current.toJson()));
        const next = Model.fromJson(JSON.parse(json), current);
        // a drag gesture that was in progress when undo/redo ran captured its
        // pre-gesture snapshot from the old model: drop it, so the next action's
        // undo step is the current (post-undo) state instead of that stale snapshot
        modelBeforeAdjusting.current = null;
        adjustingType.current = null;
        pendingBefore.current = null;
        modelRef.current = next;
        setUndoCount(undoBuffer.current.length);
        setRedoCount(redoBuffer.current.length);
        setModelState(next);
    }, []);

    const undo = React.useCallback(() => {
        restore(undoBuffer.current, redoBuffer.current);
    }, [restore]);

    const redo = React.useCallback(() => {
        restore(redoBuffer.current, undoBuffer.current);
    }, [restore]);

    const reset = React.useCallback(() => {
        undoBuffer.current = [];
        redoBuffer.current = [];
        modelBeforeAdjusting.current = null;
        adjustingType.current = null;
        pendingBefore.current = null;
        setUndoCount(0);
        setRedoCount(0);
    }, []);

    return {
        model,
        setModel,
        undo,
        redo,
        canUndo: undoCount > 0,
        canRedo: redoCount > 0,
        undoCount,
        redoCount,
        reset,
    };
}
