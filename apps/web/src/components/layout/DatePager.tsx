import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from '@ctm/ui';
import { ICON_BUTTON_CLASS } from './icon-button.js';

type DatePagerProps = {
    onStep: (direction: 1 | -1) => void;
    onToday: () => void;
    previousLabel: string;
    nextLabel: string;
};

/** Steps a dated view back and forward, by button or by arrow key. */
export function DatePager({ onStep, onToday, previousLabel, nextLabel }: DatePagerProps): React.JSX.Element {
    const { t } = useTranslation();

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;

            event.preventDefault();
            onStep(event.key === 'ArrowRight' ? 1 : -1);
        };

        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onStep]);

    return (
        <div className="-ml-3 flex items-center md:ml-0">
            <button type="button" aria-label={previousLabel} onClick={() => onStep(-1)} className={ICON_BUTTON_CLASS}>
                <Icon name="back" />
            </button>
            <Button variant="secondary" onClick={onToday} className="h-11 !px-3 text-[13px] md:h-[34px] md:!px-2.5">
                {t('tasks.today')}
            </Button>
            <button type="button" aria-label={nextLabel} onClick={() => onStep(1)} className={ICON_BUTTON_CLASS}>
                <Icon name="forward" />
            </button>
        </div>
    );
}

/** True when the arrows belong to a field or an open dialog rather than the page. */
function isTyping(target: EventTarget | null): boolean {
    if (document.querySelector('[role="dialog"]')) return true;
    if (!(target instanceof HTMLElement)) return false;

    return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}
