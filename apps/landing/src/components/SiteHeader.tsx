import type React from 'react';
import { CentralMark } from '@ctm/ui';
import copy from '../copy.json';
import { SIGN_IN_URL } from '../links';

const SECTIONS = [
    { href: '#apps', label: copy.nav.apps },
    { href: '#windows', label: copy.nav.windows },
    { href: '#assistants', label: copy.nav.assistants },
    { href: '#data', label: copy.nav.data },
];

const FOCUS =
    'rounded-ctm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** Name, section links and the way in for people who already have an account. */
export default function SiteHeader(): React.ReactElement {
    return (
        <header className="bg-ground">
            <nav aria-label={copy.nav.label} className="page-width flex min-h-[68px] items-center gap-7">
                <a href="#top" className={`flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight ${FOCUS}`}>
                    <CentralMark size={20} />
                    Central
                </a>
                <ul className="hidden gap-6 text-[15px] md:flex">
                    {SECTIONS.map((section) => (
                        <li key={section.href}>
                            <a href={section.href} className={`flex min-h-11 items-center hover:text-accent ${FOCUS}`}>
                                {section.label}
                            </a>
                        </li>
                    ))}
                </ul>
                <a
                    href={SIGN_IN_URL}
                    className={`ml-auto flex min-h-11 items-center font-medium whitespace-nowrap text-accent ${FOCUS}`}
                >
                    {copy.nav.signIn}
                </a>
            </nav>
        </header>
    );
}
