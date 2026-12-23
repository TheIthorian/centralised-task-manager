import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CommandPalette, type CommandItem } from '@ctm/ui';
import { useWorkspace } from '../workspace/WorkspaceContext.js';
import { useAppCommands } from './useAppCommands.js';

/** Mounts the command palette and owns the one shortcut that opens it. */
export function CommandPaletteHost(): React.JSX.Element {
    const { t } = useTranslation();
    const { overlay, setOverlay } = useWorkspace();
    const open = overlay === 'search';
    const commands = useAppCommands();

    const close = useCallback((): void => setOverlay(null), [setOverlay]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key !== 'k' || !(event.metaKey || event.ctrlKey)) return;

            // Chrome binds Ctrl+K to the address bar and Safari to a tab search, so the
            // default has to go before the palette can have the chord.
            event.preventDefault();
            setOverlay(open ? null : 'search');
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, setOverlay]);

    const run = (item: CommandItem): void => {
        close();
        commands.find((command) => command.id === item.id)?.run();
    };

    return (
        <CommandPalette
            open={open}
            items={commands}
            onClose={close}
            onRun={run}
            labels={{
                title: t('palette.label'),
                placeholder: t('palette.placeholder'),
                noMatch: t('palette.noMatch'),
                groups: {
                    jump: t('palette.groups.jump'),
                    views: t('palette.groups.views'),
                    task: t('palette.groups.task'),
                    acct: t('palette.groups.acct'),
                    do: t('palette.groups.do'),
                    ask: t('palette.groups.ask'),
                },
                hints: {
                    move: t('palette.hints.move'),
                    run: t('palette.hints.run'),
                    close: t('palette.hints.close'),
                    prefixes: t('palette.hints.prefixes'),
                },
            }}
        />
    );
}
