import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button, LinkButton } from '@ctm/ui';
import { CentredPage } from '../components/layout/CentredPage.js';

/** Shown for an address that matches no route. */
export function NotFoundPage(): React.JSX.Element {
    const { t } = useTranslation();
    const navigate = useNavigate();

    return (
        <CentredPage title={t('notFound.title')} description={t('notFound.body')}>
            <div className="flex flex-wrap gap-2">
                <LinkButton href="/">{t('nav.backToTasks')}</LinkButton>
                <Button variant="secondary" onClick={() => void navigate(-1)}>
                    {t('notFound.back')}
                </Button>
            </div>
        </CentredPage>
    );
}
