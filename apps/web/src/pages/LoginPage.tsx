import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button, Input } from '@ctm/ui';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { FormError } from '../components/FormError.js';
import { CentredPage } from '../components/layout/CentredPage.js';

/** Sign in, then carry on to wherever the reader was headed. */
export function LoginPage(): React.JSX.Element {
    const { t } = useTranslation();
    const { login } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (event: FormEvent): Promise<void> => {
        event.preventDefault();
        setError(null);
        setLoading(true);

        try {
            await login(email, password);
            await navigate(searchParams.get('return') ?? '/');
        } catch (cause) {
            setError(getErrorMessage(cause, t('auth.signIn.failed')));
        } finally {
            setLoading(false);
        }
    };

    return (
        <CentredPage title={t('auth.signIn.title')}>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <Input
                    label={t('auth.email')}
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    autoComplete="email"
                />
                <Input
                    label={t('auth.password')}
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    autoComplete="current-password"
                />
                <FormError message={error} />
                <Button type="submit" disabled={loading}>
                    {loading ? t('auth.signIn.pending') : t('auth.signIn.action')}
                </Button>
            </form>
            <p className="text-sm text-muted">
                {t('auth.signIn.noAccount')}{' '}
                <Link
                    to="/register"
                    className="font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                    {t('auth.register.link')}
                </Link>
            </p>
        </CentredPage>
    );
}
