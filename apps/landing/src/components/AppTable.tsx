import type React from 'react';
import { BrandIcon, type BrandKey } from '@ctm/ui';
import copy from '../copy.json';

const APPS: { brand: BrandKey; name: string }[] = [
    { brand: 'google_tasks', name: 'Google Tasks' },
    { brand: 'notion', name: 'Notion' },
    { brand: 'todoist', name: 'Todoist' },
];

/** What each app supplies, field by field, and what is left to fill in by hand. */
export default function AppTable(): React.ReactElement {
    return (
        <table aria-label={copy.apps.tableLabel} className="w-full border-collapse text-[13px] md:text-[15px]">
            <thead>
                <tr className="border-b border-line text-left align-bottom">
                    <th scope="col" className="w-[22%] py-3 text-[13px] font-medium text-muted">
                        {copy.apps.inCentral}
                    </th>
                    {APPS.map((app) => (
                        <th key={app.brand} scope="col" className="py-3 pl-3 font-semibold md:pl-3.5">
                            <span className="flex flex-col items-start gap-1.5 md:flex-row md:items-center md:gap-2.5">
                                <BrandIcon brand={app.brand} size={18} />
                                {app.name}
                            </span>
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {Object.entries(copy.apps.rows).map(([key, [field, ...values]]) => (
                    <tr key={key} className="border-b border-hair">
                        <th scope="row" className="py-2.5 text-left font-medium">
                            {field}
                        </th>
                        {values.map((value, index) => (
                            <td
                                key={APPS[index]?.brand}
                                className={value ? 'py-2.5 pl-3 md:pl-3.5' : 'py-2.5 pl-3 text-muted md:pl-3.5'}
                            >
                                {value ?? copy.apps.setInCentral}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}
