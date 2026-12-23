import { Fragment } from 'react';
import type React from 'react';
import copy from '../copy.json';

const SESSION = [
    { comment: copy.assistants.listComment, command: 'ctm tasks list --filter today' },
    {
        comment: copy.assistants.addComment,
        command: 'ctm tasks create --title "Order printer paper" --source local --due 2026-05-14',
    },
    {
        comment: copy.assistants.windowComment,
        command: 'ctm tasks set-fuzzy-deadline 6a05f2c1 --type this_week --remind daily',
    },
];

/** Three real commands, as they would be typed. */
export default function Terminal(): React.ReactElement {
    return (
        <pre
            aria-label={copy.assistants.terminalLabel}
            className="flex flex-col gap-4 rounded-overlay bg-band p-5 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap text-[#f1f3f6] md:p-7"
        >
            {SESSION.map(({ comment, command }) => (
                <code key={command}>
                    <span className="block text-[#aeb6c2]"># {comment}</span>
                    <span className="text-[#8fb2f0]">$</span>
                    {command.split(' ').map((word, index) => (
                        <Fragment key={index}>
                            {' '}
                            <span className={word.startsWith('--') ? 'whitespace-nowrap' : undefined}>{word}</span>
                        </Fragment>
                    ))}
                </code>
            ))}
        </pre>
    );
}
