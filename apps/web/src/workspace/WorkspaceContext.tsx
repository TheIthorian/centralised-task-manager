import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { MissingProviderError } from '../lib/errors.js';
import { useTaskActions, type TaskActions } from './useTaskActions.js';

type Overlay = 'search' | 'newTask' | null;

type WorkspaceContextValue = {
    actions: TaskActions;
    /** The task whose detail is open. Held in the URL, so it can be linked to and Back closes it. */
    selectedId: string | null;
    select: (id: string) => void;
    clearSelection: () => void;
    overlay: Overlay;
    setOverlay: (overlay: Overlay) => void;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const SELECTED_PARAM = 'taskId';

/** Links already sent in notifications name the task this way. */
const LINKED_PARAM = 'highlightTaskId';

/** State shared by every signed-in screen: the open task, the open overlay, and writes in flight. */
export function WorkspaceProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
    const actions = useTaskActions();
    const [params, setParams] = useSearchParams();
    const [overlay, setOverlay] = useState<Overlay>(null);
    const selectedId = params.get(SELECTED_PARAM) ?? params.get(LINKED_PARAM);

    const setSelected = useCallback(
        (id: string | null): void => {
            setParams((current) => {
                const next = new URLSearchParams(current);

                next.delete(LINKED_PARAM);

                if (id) next.set(SELECTED_PARAM, id);
                else next.delete(SELECTED_PARAM);

                return next;
            });
        },
        [setParams],
    );

    const value = useMemo(
        (): WorkspaceContextValue => ({
            actions,
            selectedId,
            select: setSelected,
            clearSelection: () => setSelected(null),
            overlay,
            setOverlay,
        }),
        [actions, overlay, selectedId, setSelected],
    );

    return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

/** Reads the workspace. Throws outside the provider, which is a wiring bug. */
export function useWorkspace(): WorkspaceContextValue {
    const value = useContext(WorkspaceContext);

    if (!value) throw new MissingProviderError({ hook: 'useWorkspace', provider: 'WorkspaceProvider' });

    return value;
}
