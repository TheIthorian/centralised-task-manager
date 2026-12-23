import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import { Icon } from './Icon.js';

describe('Icon', () => {
    it('stays out of the accessibility tree, because the control names itself', async () => {
        const { container } = render(
            <button type="button" aria-label="Search">
                <Icon name="search" />
            </button>,
        );

        expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
        expect(await axe(container)).toHaveNoViolations();
    });
});
