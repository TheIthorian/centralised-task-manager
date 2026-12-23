import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { WindowBar } from './WindowBar.js';

describe('WindowBar', () => {
    it('says in words how long is left', async () => {
        const { container } = render(<WindowBar elapsed={0.4} label="3 days left" />);

        expect(screen.getByText('3 days left')).toBeInTheDocument();
        expect(await axe(container)).toHaveNoViolations();
    });
});
