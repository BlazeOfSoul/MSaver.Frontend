/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('Analytics overview panel responsive styles', () => {
    const styles = readFileSync(
        join(
            process.cwd(),
            'src/app/features/home/ui/components/analytics-overview-panel/analytics-overview-panel.component.css',
        ),
        'utf8',
    ).concat(
        readFileSync(
            join(
                process.cwd(),
                'src/app/features/home/ui/components/analytics-overview-panel/analytics-overview-panel.part-2.css',
            ),
            'utf8',
        ),
    );

    it('stretches the three overview metric cards evenly across desktop width', () => {
        const desktopMetricGridRule = styles.match(
            /@media\s*\(min-width:\s*1200px\)\s*\{[\s\S]*?\.metric-grid\s*\{(?<body>[^}]*)\}/,
        );

        expect(desktopMetricGridRule?.groups?.['body']).toContain(
            'grid-template-columns: repeat(3, minmax(0, 1fr))',
        );
        expect(desktopMetricGridRule?.groups?.['body']).not.toContain(
            'grid-template-columns: repeat(4, minmax(0, 1fr))',
        );
    });

    it('uses the shared equal-width switcher for the three analytics views', () => {
        const shared = readFileSync(
            join(process.cwd(), 'src/app/shared/ui/section-tabs/section-tabs.css'),
            'utf8',
        );
        const template = readFileSync(
            join(
                process.cwd(),
                'src/app/features/home/ui/components/analytics-overview-panel/analytics-overview-panel.component.html',
            ),
            'utf8',
        );
        expect(template).toMatch(/<ms-section-tabs\s+class="analytics-view-tabs"/);
        expect(shared).toMatch(/grid-auto-columns:\s*minmax\(0,\s*1fr\)/);
        expect(styles).not.toContain('.analytics-view-tabs {');
    });

    it('keeps the account filter and the export button in one row on small screens', () => {
        expect(styles).toMatch(
            /\.analytics-toolbar\.analytics-account-filter\s*\{[^}]*display:\s*flex/s,
        );
        const exportButton = styles.match(
            /\.analytics-account-filter > \.analytics-toolbar__export\s*\{([^}]*)\}/,
        );
        expect(exportButton?.[1]).toContain('flex: none;');
        expect(styles).not.toMatch(/\.analytics-toolbar__export\s*\{[^}]*width:\s*100%/);
    });
});
