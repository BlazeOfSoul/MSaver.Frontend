/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const readPlanningFile = (fileName: string): string =>
    readFileSync(
        join(process.cwd(), 'src/app/features/home/ui/tab-panels/planning-tab', fileName),
        'utf8',
    );

describe('PlanningTab responsive styles', () => {
    const baseStyles = readPlanningFile('planning-tab.component.css');
    const dialogStyles = readPlanningFile('planning-tab.part-3.css');
    const modalStyles = readPlanningFile('planning-tab.part-5.css');
    const listStyles = readPlanningFile('planning-tab.recurring-list.css');
    const actionStyles = readPlanningFile('../../../../../shared/ui/row-actions/row-actions.css');
    const template = readPlanningFile('planning-tab.component.html');

    it('uses the same compact two-column form structure as existing app dialogs', () => {
        expect(baseStyles).toMatch(
            /\.planning-form--recurring\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s,
        );
        expect(dialogStyles).toMatch(
            /\.planning-date-time,\s*\.planning-form--recurring\s*>\s*ms-button\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/s,
        );
        expect(modalStyles).toContain('width: min(42rem, calc(100vw - 2rem))');
    });

    it('places the schedule title, amount and actions on one phone row', () => {
        const mobile = listStyles.slice(listStyles.lastIndexOf('@media'));
        expect(mobile).toMatch(/\.combo-plan-actions\s*\{[^}]*grid-area:\s*1 \/ 3/);
        expect(mobile).toMatch(/\.combo-plan-sum\s*\{[^}]*grid-area:\s*1 \/ 2/);
        expect(template).toContain('class="combo-plan-actions"');
    });

    it('uses two equal confirmation actions and a passive future status', () => {
        expect(dialogStyles).toMatch(
            /\.planning-confirm-dialog__actions\s*\{[^}]*grid-template-columns:\s*repeat\(2,/s,
        );
        expect(template).toContain('class="plan-upcoming-status"');
        expect(template.match(/\[fullWidth\]="true"/g)?.length).toBeGreaterThanOrEqual(3);
    });

    it('gives the schedule actions a touch target of at least 44 pixels', () => {
        expect(actionStyles).toMatch(/\.row-actions-trigger\s*\{[^}]*width: 44px;[^}]*height: 44px;/s);
        expect(listStyles).toContain('--control-height: 44px');
        expect(template).toContain('(onClick)="completeRecurringTransaction(item)"');
        expect(template).toContain('<ms-row-actions');
    });

    it('hides decorative Material Symbols from assistive technology', () => {
        const iconTags = template.match(
            /<span\b[^>]*class="[^"]*\bmaterial-symbols-outlined\b[^"]*"[^>]*>/g,
        );

        expect(iconTags?.length).toBeGreaterThan(0);
        for (const tag of iconTags ?? []) {
            expect(tag).toContain('aria-hidden="true"');
        }
    });
});
