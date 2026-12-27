import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { captureInstallPrompt } from '../../lib/install-prompt.js';
import { InstallSection } from './InstallSection.js';

function offerInstall(): { event: Event; prompt: ReturnType<typeof vi.fn> } {
    const prompt = vi.fn().mockResolvedValue({ outcome: 'dismissed' });
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt });

    act(() => void window.dispatchEvent(event));

    return { event, prompt };
}

describe('InstallSection', () => {
    beforeAll(() => captureInstallPrompt());

    it('shows nothing until the browser offers to install the app', async () => {
        const { container } = render(<InstallSection />);

        expect(container).toBeEmptyDOMElement();

        const { event } = offerInstall();

        expect(event.defaultPrevented).toBe(true);
        expect(screen.getByRole('button', { name: 'Install' })).toBeInTheDocument();
        expect(await axe(container)).toHaveNoViolations();
    });

    it('opens the dialog from an offer made before it was on screen, once', async () => {
        const { prompt } = offerInstall();

        render(<InstallSection />);
        await userEvent.click(screen.getByRole('button', { name: 'Install' }));

        expect(prompt).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
    });

    it('goes away when the app is installed another way', () => {
        offerInstall();
        render(<InstallSection />);
        act(() => void window.dispatchEvent(new Event('appinstalled')));

        expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
    });
});
