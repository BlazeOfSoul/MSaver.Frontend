/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('Transaction journal row mobile styles', () => {
    const mobileStyles = readFileSync(
        join(
            process.cwd(),
            'src/app/features/home/ui/components/transaction-journal/transaction-journal-rows/transaction-journal-rows.part-2.css',
        ),
        'utf8',
    );

    it('stretches readable row action buttons across the mobile card', () => {
        const actionsRule = extractLastRule(mobileStyles, '.compact-details .compact-actions');
        const actionButtonRule = extractLastRule(mobileStyles, '.compact-actions ms-button');
        expect(actionsRule).toContain('repeat(2, minmax(0, 1fr))');
        expect(actionsRule).toContain('width: 100%');
        expect(actionButtonRule).toContain('width: 100%');
        expect(actionButtonRule).toContain('min-width: 0');
    });

    function extractLastRule(styles: string, selector: string): string {
        const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const matches = [
            ...styles.matchAll(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`, 'g')),
        ];

        expect(matches.length).toBeGreaterThan(0);

        return matches.at(-1)![1];
    }
});
