import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnalyticsMetricCard } from '../../home-page.models';
import {
    AnalyticsOverviewPanelComponent,
    AnalyticsViewOption,
} from './analytics-overview-panel.component';

describe('AnalyticsOverviewPanelComponent', () => {
    let fixture: ComponentFixture<AnalyticsOverviewPanelComponent>;

    const views: ReadonlyArray<AnalyticsViewOption> = [
        { id: 'monthly', label: 'Месяц', icon: 'calendar_month' },
        { id: 'yearly', label: 'Год', icon: 'query_stats' },
        { id: 'tables', label: 'Таблицы', icon: 'table_chart' },
    ];

    const metrics: ReadonlyArray<AnalyticsMetricCard> = [
        {
            id: 'income',
            label: 'Доходы',
            value: '1 000 Br',
            caption: 'За месяц',
        },
        {
            id: 'expense',
            label: 'Расходы',
            value: '400 Br',
            caption: 'За месяц',
        },
    ];

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AnalyticsOverviewPanelComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(AnalyticsOverviewPanelComponent);
        fixture.componentRef.setInput('metrics', metrics);
        fixture.componentRef.setInput('accountOptions', [
            { value: 'all', label: 'Все счета' },
            { value: 'main', label: 'Основной' },
        ]);
        fixture.componentRef.setInput('selectedAccountId', 'all');
        fixture.componentRef.setInput('views', views);
        fixture.componentRef.setInput('activeView', 'monthly');
    });

    it('renders analytics metrics and marks the active view tab', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const cards = Array.from(host.querySelectorAll('.metric-card'));
        const tabs = Array.from(host.querySelectorAll('.analytics-view-tabs [role="tab"]'));

        expect(cards).toHaveLength(2);
        expect(cards[0].textContent ?? '').toContain('Доходы');
        expect(cards[0].textContent ?? '').toContain('1 000 Br');
        expect(cards[1].textContent ?? '').toContain('Расходы');
        expect(tabs[0].getAttribute('aria-selected')).toBe('true');
        expect(tabs[1].getAttribute('aria-selected')).toBe('false');
        expect(tabs[0].querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe(
            'calendar_month',
        );
    });

    it('hides the account-specific controls only while planning across accounts', () => {
        const host = fixture.nativeElement as HTMLElement;
        fixture.componentRef.setInput('selectedAccountId', 'main');
        fixture.componentRef.setInput('activeView', 'plan');
        fixture.detectChanges();
        expect(host.querySelector('ms-select')).toBeNull();
        expect(host.querySelector('[aria-label="Экспорт CSV"]')).toBeNull();
        fixture.componentRef.setInput('activeView', 'monthly');
        fixture.detectChanges();
        expect(host.querySelector('ms-select')?.textContent).toContain('Основной');
    });

    it('emits view and account changes from panel controls', () => {
        const viewSpy = vi.fn();
        const accountSpy = vi.fn();
        fixture.componentInstance.viewChange.subscribe(viewSpy);
        fixture.componentInstance.accountChange.subscribe(accountSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelectorAll<HTMLElement>('.analytics-view-tabs [role="tab"]')[2]?.click();
        fixture.componentInstance.accountChange.emit('main');

        expect(viewSpy).toHaveBeenCalledWith('tables');
        expect(accountSpy).toHaveBeenCalledWith('main');
    });
    it('emits export requests and reflects the disabled state', () => {
        const exportSpy = vi.fn();
        fixture.componentInstance.exportRequested.subscribe(exportSpy);
        fixture.componentRef.setInput('exportDisabled', true);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const exportButton = host.querySelector<HTMLElement>('.analytics-toolbar__export');

        expect(exportButton?.textContent ?? '').toContain('Экспорт CSV');
        expect(exportButton?.getAttribute('aria-disabled')).toBe('true');

        exportButton?.click();
        expect(exportSpy).not.toHaveBeenCalled();

        fixture.componentRef.setInput('exportDisabled', false);
        fixture.componentRef.setInput('exportLoading', true);
        fixture.detectChanges();

        expect(exportButton?.getAttribute('aria-busy')).toBe('true');
        exportButton?.click();
        expect(exportSpy).not.toHaveBeenCalled();

        fixture.componentRef.setInput('exportLoading', false);
        fixture.detectChanges();
        exportButton?.click();

        expect(exportSpy).toHaveBeenCalledOnce();
    });
});
