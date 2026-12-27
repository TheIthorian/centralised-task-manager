import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { UpdateUserDto } from '@ctm/api-client';
import { Button, Input } from '@ctm/ui';
import { getErrorMessage } from '../api/error-message.js';
import { useAuth } from '../auth/AuthContext.js';
import { FormError } from '../components/FormError.js';
import { DataSection } from '../components/settings/DataSection.js';
import { InstallSection } from '../components/settings/InstallSection.js';
import { SettingsPage } from '../components/settings/SettingsPage.js';
import { useToast } from '../toast/ToastContext.js';

/** Settings: sign-in details, a copy of the data, and closing the account. */
export function ProfilePage(): React.JSX.Element {
    const { t } = useTranslation();
    const { logout } = useAuth();

    return (
        <SettingsPage title={t('account.title')}>
            <SignInDetails />
            <DataSection />
            <InstallSection />
            <section className="flex flex-col items-start gap-3 border-t border-hair pt-6">
                <h3 className="text-sm font-semibold text-fg">{t('account.signOut.title')}</h3>
                <Button variant="secondary" onClick={() => void logout()}>
                    {t('account.signOut.action')}
                </Button>
            </section>
            <DeleteAccount />
        </SettingsPage>
    );
}

function SignInDetails(): React.JSX.Element {
    const { t } = useTranslation();
    const { user, updateUser, api } = useAuth();
    const { showToast } = useToast();
    const [email, setEmail] = useState(user?.email ?? '');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const save = useMutation({
        mutationFn: (dto: UpdateUserDto) => api.updateMe({ dto }),
        onSuccess: (saved) => {
            updateUser(saved);
            setCurrentPassword('');
            setNewPassword('');
            showToast({ title: t('account.saved') });
        },
    });

    const handleSubmit = (event: FormEvent): void => {
        event.preventDefault();
        save.mutate({ email, ...(currentPassword && { currentPassword, newPassword }) });
    };

    return (
        <form onSubmit={handleSubmit} className="flex max-w-[400px] flex-col items-stretch gap-4">
            <Input
                label={t('auth.email')}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
            />
            <Input
                label={t('account.currentPassword')}
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
            />
            <Input
                label={t('account.newPassword')}
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={!currentPassword}
                required={currentPassword !== ''}
            />
            <p className="text-[13px] text-muted">{t('account.passwordHint')}</p>
            <FormError message={save.isError ? getErrorMessage(save.error, t('errors.tryAgain')) : null} />
            <Button type="submit" disabled={save.isPending} className="self-start">
                {save.isPending ? t('common.saving') : t('common.save')}
            </Button>
        </form>
    );
}

function DeleteAccount(): React.JSX.Element {
    const { t } = useTranslation();
    const { user, logout, api } = useAuth();
    const [confirming, setConfirming] = useState(false);
    const [typed, setTyped] = useState('');
    const remove = useMutation({ mutationFn: () => api.deleteMe(), onSuccess: () => logout() });

    return (
        <section className="flex flex-col items-start gap-3 border-t border-hair pt-6">
            <h3 className="text-sm font-semibold text-fg">{t('account.delete.title')}</h3>
            <p className="text-sm text-muted">{t('account.delete.body')}</p>
            {confirming ? (
                <form
                    onSubmit={(event) => {
                        event.preventDefault();
                        remove.mutate();
                    }}
                    className="flex w-full max-w-[400px] flex-col gap-3"
                >
                    <Input
                        label={t('account.delete.typeEmail')}
                        type="email"
                        autoComplete="off"
                        value={typed}
                        onChange={(event) => setTyped(event.target.value)}
                    />
                    <FormError message={remove.isError ? getErrorMessage(remove.error, t('errors.tryAgain')) : null} />
                    <div className="flex gap-2">
                        <Button type="submit" variant="danger" disabled={typed !== user?.email || remove.isPending}>
                            {remove.isPending ? t('account.delete.pending') : t('account.delete.confirm')}
                        </Button>
                        <Button
                            variant="secondary"
                            onClick={() => {
                                setConfirming(false);
                                setTyped('');
                            }}
                        >
                            {t('common.cancel')}
                        </Button>
                    </div>
                </form>
            ) : (
                <Button variant="danger" onClick={() => setConfirming(true)}>
                    {t('account.delete.action')}
                </Button>
            )}
        </section>
    );
}
