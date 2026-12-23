import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { DensityProvider } from './theme/DensityContext.js';
import { ThemeProvider } from './theme/ThemeContext.js';
import { ToastProvider } from './toast/ToastContext.js';
import { WorkspaceProvider } from './workspace/WorkspaceContext.js';

/** Renders a signed-in screen at a path, with everything the shell would put around it. */
export function renderInWorkspace({ ui, path = '/' }: { ui: React.ReactNode; path?: string }): HTMLElement {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    return render(
        <MemoryRouter initialEntries={[path]}>
            <ThemeProvider>
                <DensityProvider>
                    <QueryClientProvider client={client}>
                        <ToastProvider>
                            <WorkspaceProvider>
                                {ui}
                                <CurrentPath />
                            </WorkspaceProvider>
                        </ToastProvider>
                    </QueryClientProvider>
                </DensityProvider>
            </ThemeProvider>
        </MemoryRouter>,
    ).container;
}

function CurrentPath(): React.JSX.Element {
    const { pathname, search } = useLocation();

    return <output data-testid="path">{pathname + search}</output>;
}
