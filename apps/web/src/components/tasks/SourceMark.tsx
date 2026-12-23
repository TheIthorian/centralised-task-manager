import { useTranslation } from 'react-i18next';
import { BrandIcon, CentralMark } from '@ctm/ui';
import { getSourceBrand, getSourceLabel } from '../../lib/source-labels.js';

type SourceMarkProps = {
    source: string;
    size?: number;
    /** Adds the source's name beside the mark. */
    named?: boolean;
};

/** Where a task lives, as a mark or a mark and a name. */
export function SourceMark({ source, size = 14, named = false }: SourceMarkProps): React.JSX.Element {
    const { t } = useTranslation();
    const brand = getSourceBrand(source);
    const label = source === 'local' ? t('app.name') : getSourceLabel(source);

    if (named) {
        return (
            <span className="inline-flex min-w-0 items-center gap-2">
                {brand ? <BrandIcon brand={brand} size={size} /> : <CentralMark size={size} />}
                <span className="truncate">{label}</span>
            </span>
        );
    }

    if (!brand) return <CentralMark size={size} label={label} />;

    return (
        <span role="img" aria-label={label} className="inline-flex shrink-0">
            <BrandIcon brand={brand} size={size} />
        </span>
    );
}
