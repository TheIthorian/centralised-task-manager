import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Button, Input } from '@ctm/ui';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { FormError } from '../components/FormError.js';
import { CentredPage } from '../components/layout/CentredPage.js';

/** Create an account and go straight in. */
export function RegisterPage(): React.JSX.Element {
    const { t } = useTranslation();
    const { register } = useAuth();
    const navigate = useNavigate();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (event: FormEvent): Promise<void> => {
        event.preventDefault();
        setError(null);

        if (password !== confirm) {
            setError(t('auth.register.mismatch'));

            return;
        }

        setLoading(true);

        try {
            await register(name, email, password);
            await navigate('/');
        } catch (cause) {
            setError(getErrorMessage(cause, t('auth.register.failed')));
        } finally {
            setLoading(false);
        }
    };

    return (
        <CentredPage title={t('auth.register.title')} description={t('auth.register.description')}>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <Input
                    label={t('auth.name')}
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    autoComplete="name"
                />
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
                    autoComplete="new-password"
                />
                <Input
                    label={t('auth.confirmPassword')}
                    type="password"
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    required
                    autoComplete="new-password"
                />
                <FormError message={error} />
                <Button type="submit" disabled={loading}>
                    {loading ? t('auth.register.pending') : t('auth.register.action')}
                </Button>
            </form>
            <p className="text-sm text-muted">
                {t('auth.register.haveAccount')}{' '}
                <Link
                    to="/login"
                    className="font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                    {t('auth.signIn.link')}
                </Link>
            </p>
        </CentredPage>
    );
}
