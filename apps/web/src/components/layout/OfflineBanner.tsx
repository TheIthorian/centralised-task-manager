import { useTranslation } from 'react-i18next';
import { Banner } from '@ctm/ui';
import { useOpenTasks } from '../../hooks/useOpenTasks.js';

/** Says that the server cannot be reached, and how old the tasks on screen are. */
export function OfflineBanner(): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { data, dataUpdatedAt } = useOpenTasks();
    const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });

    return (
        <div className="px-4 py-3 md:px-5">
            <Banner
                tone="info"
                title={t('offline.title')}
                body={data ? t('offline.body', { when: when.format(dataUpdatedAt) }) : t('offline.nothingSaved')}
            />
        </div>
    );
}
