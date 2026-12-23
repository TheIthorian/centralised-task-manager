import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { axe } from 'jest-axe';
import { CentralMark } from './CentralMark.js';

describe('CentralMark', () => {
    it('is an image with a name when it stands alone', async () => {
        const { container } = render(<CentralMark label="Central" />);

        expect(screen.getByRole('img', { name: 'Central' })).toBeInTheDocument();
        expect(await axe(container)).toHaveNoViolations();
    });

    it('is decorative without a label', () => {
        render(<CentralMark />);

        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });
});
