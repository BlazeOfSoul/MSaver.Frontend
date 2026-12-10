import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MS_CATEGORY_COLORS } from '../../../../../shared/theme/theme-colors';
import { ChartCardComponent } from '../../components/chart-card/chart-card.component';
import { AnalyticsTabComponent } from './analytics-tab.component';

describe('AnalyticsTabComponent', () => {
    let fixture: ComponentFixture<AnalyticsTabComponent>;
    let component: AnalyticsTabComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AnalyticsTabComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(AnalyticsTabComponent);
        component = fixture.componentInstance;

        fixture.componentRef.setInput('metrics', []);
        fixture.componentRef.setInput('incomeVsExpense', []);
        fixture.componentRef.setInput('categoryMonthTable', {
            months: [],
            incomeRows: [],
            expenseRows: [],
            debtRows: [],
        });
        fixture.componentRef.setInput('expenseCategories', []);
        fixture.componentRef.setInput('incomeCategories', []);
        fixture.componentRef.setInput('monthlyExpenses', []);
        fixture.componentRef.setInput('balanceDynamics', []);
        fixture.componentRef.setInput('transferIncome', []);
        fixture.componentRef.setInput('tagExpenses', []);
        fixture.componentRef.setInput('topExpenses', []);
        fixture.componentRef.setInput('accountOptions', [{ value: 'all', label: 'All' }]);
        fixture.componentRef.setInput('selectedAccountId', 'all');
        fixture.componentRef.setInput('selectedMonth', new Date(2026, 6, 1));
        fixture.componentRef.setInput('transactions', []);
    });

    it('associates the selected analytics tab with its panel when switching by keyboard', () => {
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const active = () =>
            host.querySelector<HTMLButtonElement>('.analytics-view-tabs [aria-selected="true"]')!;
        for (const id of ['monthly', 'yearly', 'tables']) {
            const tab = active();
            const panel = host.querySelector<HTMLElement>('[role="tabpanel"]')!;
            expect(tab.id).toBe('analytics-tab-' + id);
            expect(tab.getAttribute('aria-controls')).toBe(panel.id);
            expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
            tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
            fixture.detectChanges();
        }
        expect(active().id).toBe('analytics-tab-monthly');
    });

    it('uses concise singular labels for month and year view tabs', () => {
        expect(component.analyticsViews.map((view) => view.label)).toEqual([
            'Месяц',
            'Год',
            'Таблицы',
        ]);
        expect(component.analyticsViews.map((view) => view.id)).not.toContain('tags');
    });

    it('expands one day chart, selects a day from the chart and changes the drilldown month', () => {
        const unconverted = new Map<string, number>();
        fixture.componentRef.setInput('dailyExpenses', {
            month: new Date(2026, 6, 1),
            total: 12,
            unconverted,
            days: [
                { number: 1, total: 0, unconverted, categories: [] },
                {
                    number: 2,
                    total: 12,
                    unconverted,
                    categories: [
                        { id: 'food', name: 'Еда', color: '#23c78b', total: 12, unconverted },
                    ],
                },
            ],
            datasets: [{ label: 'Еда', color: '#23c78b', data: [0, 12] }],
        });
        fixture.componentRef.setInput('currencyCode', 'BYN');
        component.setActiveView('yearly');
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const toggle = host.querySelector<HTMLElement>('ms-button[aria-expanded]')!;
        expect(toggle.textContent).toContain('Раскрыть по дням');
        expect(host.querySelector('#daily-expenses')).toBeNull();
        toggle.click();
        fixture.detectChanges();

        const dailyExpenses = host.querySelector('#daily-expenses')!;
        const chart = fixture.debugElement.query(By.css('#daily-expenses ms-chart-card'))
            .componentInstance as ChartCardComponent;
        expect(dailyExpenses.querySelectorAll('canvas')).toHaveLength(1);
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        expect(dailyExpenses.textContent).toContain('Итого за месяц');
        expect(dailyExpenses.textContent).not.toContain('Итого за день');

        chart.pointSelected.emit(1);
        fixture.detectChanges();
        const breakdown = dailyExpenses.querySelector('.daily-expenses__breakdown')!;
        expect(breakdown.textContent).toContain('Итого за день');
        expect(breakdown.textContent).toContain('12,00 Br');
        expect(breakdown.textContent).toContain('Еда');

        const receivedMonths: number[] = [];
        component.dailyExpenseMonthChange.subscribe((month) => receivedMonths.push(month));
        const monthSelect = dailyExpenses.querySelector<HTMLElement>(
            'ms-select [role="combobox"]',
        )!;
        monthSelect.click();
        fixture.detectChanges();
        dailyExpenses.querySelector<HTMLElement>('[role="option"]')!.click();
        fixture.detectChanges();

        expect(receivedMonths).toEqual([0]);
        toggle.click();
        fixture.detectChanges();
        expect(host.querySelector('#daily-expenses')).toBeNull();
    });

    it('downloads the CSV and releases its temporary object URL', () => {
        fixture.componentRef.setInput('transactions', [
            {
                id: 'transaction-id',
                account: {
                    id: 'account-id',
                    name: 'Main',
                    color: '#23c78b',
                    currencyCode: 'BYN',
                    isArchived: false,
                },
                category: {
                    id: 'category-id',
                    name: 'Food',
                    type: 'Debit',
                    color: '#ff6f91',
                },
                amount: -12.5,
                date: '2026-07-19T10:00:00.000Z',
                description: 'Lunch',
            },
        ]);
        fixture.detectChanges();

        const createDescriptor = Object.getOwnPropertyDescriptor(window.URL, 'createObjectURL');
        const revokeDescriptor = Object.getOwnPropertyDescriptor(window.URL, 'revokeObjectURL');
        const createObjectUrl = vi.fn((_blob: Blob) => 'blob:transactions');
        const revokeObjectUrl = vi.fn();
        Object.defineProperty(window.URL, 'createObjectURL', {
            configurable: true,
            value: createObjectUrl,
        });
        Object.defineProperty(window.URL, 'revokeObjectURL', {
            configurable: true,
            value: revokeObjectUrl,
        });
        const clickSpy = vi
            .spyOn(HTMLAnchorElement.prototype, 'click')
            .mockImplementation(() => undefined);

        try {
            component.exportTransactionsCsv();

            expect(createObjectUrl).toHaveBeenCalledOnce();
            expect(createObjectUrl.mock.calls[0][0].type).toBe('text/csv;charset=utf-8');
            expect(clickSpy).toHaveBeenCalledOnce();
            expect(revokeObjectUrl).toHaveBeenCalledWith('blob:transactions');
            expect(
                document.querySelector('a[download="msaver-operations-2026-07-all.csv"]'),
            ).toBeNull();
        } finally {
            clickSpy.mockRestore();
            if (createDescriptor) {
                Object.defineProperty(window.URL, 'createObjectURL', createDescriptor);
            } else {
                Reflect.deleteProperty(window.URL, 'createObjectURL');
            }
            if (revokeDescriptor) {
                Object.defineProperty(window.URL, 'revokeObjectURL', revokeDescriptor);
            } else {
                Reflect.deleteProperty(window.URL, 'revokeObjectURL');
            }
        }
    });
    it('renders the monthly slice section with an even set of useful charts', () => {
        fixture.componentRef.setInput('expenseCategories', [
            category('food', 'Food', 75, '#ff6f91'),
        ]);
        fixture.componentRef.setInput('incomeCategories', [
            category('salary', 'Salary', 120, '#23c78b', 'income'),
        ]);
        fixture.componentRef.setInput('topExpenses', [category('food', 'Food', 75, '#ff6f91')]);
        fixture.componentRef.setInput('tagExpenses', [category('home-tag', 'Home', 20, '#67a6c1')]);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const chartTitles = Array.from(host.querySelectorAll('ms-chart-card h3')).map((title) =>
            title.textContent?.trim(),
        );

        expect(host.textContent ?? '').toContain('Месячный срез');
        expect(host.querySelectorAll('.analytics-section ms-chart-card')).toHaveLength(5);
        expect(chartTitles).toContain('Доходы и расходы');
        expect(chartTitles).toContain('Расходы по тегам');
    });

    it('builds one doughnut dataset with one value and color per expense category', () => {
        fixture.componentRef.setInput('expenseCategories', [
            category('rent', 'Rent', 100, '#23c78b'),
            category('food', 'Food', 50, '#ff6f91'),
            category('tax', 'Tax', 25, '#67a6c1'),
        ]);
        fixture.componentRef.setInput('incomeCategories', []);

        const datasets = component.expenseCategoryDatasets();

        expect(datasets).toHaveLength(1);
        expect(datasets[0].data).toEqual([100, 50, 25]);
        expect(datasets[0].colors).toEqual(['#23c78b', '#ff6f91', '#67a6c1']);
    });

    it('builds one doughnut dataset with one value and color per income category', () => {
        fixture.componentRef.setInput('expenseCategories', []);
        fixture.componentRef.setInput('incomeCategories', [
            category('salary', 'Salary', 1000, '#23c78b', 'income'),
            category('bonus', 'Bonus', 200, '#e8b45d', 'income'),
        ]);

        const datasets = component.incomeCategoryDatasets();

        expect(datasets).toHaveLength(1);
        expect(datasets[0].data).toEqual([1000, 200]);
        expect(datasets[0].colors).toEqual(['#23c78b', '#e8b45d']);
    });

    it('filters tag expense chart by the selected tag', () => {
        fixture.componentRef.setInput('tagExpenses', [
            category('home-tag', 'Home', 120, '#67a6c1'),
            category('transport-tag', 'Transport', 40, '#23c78b'),
        ]);

        component.selectedTagExpenseId.set('transport-tag');

        expect(component.tagExpenseLabels()).toEqual(['Transport']);
        expect(component.tagExpenseDatasets()[0].data).toEqual([40]);
    });

    it('uses a doughnut chart for tags by default', () => {
        expect(component.tagChartType()).toBe('doughnut');
    });

    it('builds a net cash flow chart from income and expenses', () => {
        fixture.componentRef.setInput('incomeVsExpense', [
            { label: 'Янв', income: 120, expense: 80 },
            { label: 'Фев', income: 60, expense: 90 },
        ]);

        expect(component.netCashFlowLabels()).toEqual(['Янв', 'Фев']);
        expect(component.netCashFlowDatasets()[0].data).toEqual([40, -30]);
    });

    it('shows account effects instead of equal incoming/outgoing totals for all accounts', () => {
        component.activeView.set('yearly');
        fixture.componentRef.setInput('transferAccounts', [
            {
                id: 'cash',
                name: 'Cash',
                currency: 'BYN',
                color: '#23c78b',
                incoming: 25,
                outgoing: 0,
                net: 25,
            },
        ]);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        expect(host.textContent).toContain('Переводы по счетам');
        expect(host.querySelector('ms-transfer-summary ms-chart-card')).toBeNull();
        expect(host.querySelector('ms-transfer-summary table')).not.toBeNull();
        expect(host.textContent).toContain('Cash');
        expect(host.textContent).not.toContain('Переводы выбранного счёта');
    });

    it('renders yearly transfers into accounts as a separate chart', () => {
        fixture.componentRef.setInput('selectedAccountId', 'main');
        fixture.componentRef.setInput('transferIncome', [
            { label: 'Jan', value: 150 },
            { label: 'Feb', value: 0 },
        ]);
        component.activeView.set('yearly');

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const chartTitles = Array.from(host.querySelectorAll('ms-chart-card h3')).map((title) =>
            title.textContent?.trim(),
        );

        expect(chartTitles).toContain('Переводы выбранного счёта');
        expect(component.transferIncomeLabels()).toEqual(['Jan', 'Feb']);
        expect(component.transferIncomeDatasets()[0].data).toEqual([150, 0]);
    });

    it('renders the tag chart inside the month view without a separate tags tab', () => {
        fixture.componentRef.setInput('tagExpenses', [
            category('home-tag', 'Home', 120, '#67a6c1'),
            category('transport-tag', 'Transport', 40, '#23c78b'),
        ]);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const chart = host.querySelector('.tag-chart-section ms-chart-card');
        const filterStrip = host.querySelector('.tag-filter-strip');

        expect(chart).not.toBeNull();
        expect(filterStrip).toBeNull();
        expect(host.querySelectorAll('.tag-filter-button')).toHaveLength(0);
        expect(component.analyticsViews.map((view) => view.id)).not.toContain('tags');
    });

    it('keeps the analytics tab layout stretched instead of collapsing around wide content', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const layout = host.querySelector<HTMLElement>('.analytics-layout');

        expect(layout).not.toBeNull();
        expect(getComputedStyle(layout!).width).toBe('100%');
        expect(getComputedStyle(layout!).minWidth).toBe('0px');
    });

    it('passes all category data through so the chart can expose every grouped item', () => {
        fixture.componentRef.setInput(
            'expenseCategories',
            Array.from({ length: 12 }, (_, index) =>
                category(`category-${index}`, `Category ${index}`, 120 - index, '#23c78b'),
            ),
        );

        expect(component.expenseCategoryLabels()).toHaveLength(12);
        expect(component.expenseCategoryLabels().at(-1)).toBe('Category 11');
        expect(component.expenseCategoryDatasets()[0].data.at(-1)).toBe(109);
    });

    it('uses the shared fallback palette for generated analytics category colors', () => {
        fixture.componentRef.setInput(
            'expenseCategories',
            Array.from({ length: 12 }, (_, index) =>
                category(`category-${index}`, `Category ${index}`, 120 - index, ''),
            ),
        );

        const colors = component.expenseCategoryDatasets()[0].colors ?? [];

        expect(colors.slice(0, 3)).toEqual(MS_CATEGORY_COLORS.slice(0, 3));
        expect(colors.at(-1)).toBe(MS_CATEGORY_COLORS[11 % MS_CATEGORY_COLORS.length]);
    });

    it('includes all tags in a ring but keeps the selected limit for bars', () => {
        fixture.componentRef.setInput(
            'tagExpenses',
            Array.from({ length: 30 }, (_, i) =>
                category(`tag-${i}`, `Tag ${i}`, 30 - i, '#23c78b'),
            ),
        );
        expect(component.tagExpenseLabels()).toHaveLength(30);
        component.setTagChartType('bar');
        expect(component.tagExpenseLabels()).toHaveLength(10);
    });

    it('renders month-by-category tables in the tables view', () => {
        fixture.componentRef.setInput('categoryMonthTable', {
            months: ['янв.', 'фев.'],
            incomeRows: [
                {
                    id: 'salary',
                    name: 'Salary',
                    color: '#23c78b',
                    type: 'income',
                    cells: [
                        { label: 'янв.', value: 100, formattedValue: '100 Br' },
                        { label: 'фев.', value: 120, formattedValue: '120 Br' },
                    ],
                    totalValue: 220,
                    formattedTotal: '220 Br',
                },
            ],
            expenseRows: [
                {
                    id: 'food',
                    name: 'Food',
                    color: '#ff6f91',
                    type: 'expense',
                    cells: [
                        { label: 'янв.', value: 50, formattedValue: '50 Br' },
                        { label: 'фев.', value: 40, formattedValue: '40 Br' },
                    ],
                    totalValue: 90,
                    formattedTotal: '90 Br',
                },
            ],
        });
        component.activeView.set('tables');

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelectorAll('.analytics-table')).toHaveLength(3);
        expect(host.textContent ?? '').toContain('Расходы по категориям');
        expect(host.textContent ?? '').toContain('Доходы по категориям');
        expect(host.textContent ?? '').toContain('Food');
        expect(host.textContent ?? '').toContain('Salary');
    });

    it('renders table footers and a debt table in the tables view', () => {
        fixture.componentRef.setInput('categoryMonthTable', {
            months: ['Jan', 'Feb'],
            incomeRows: [tableRow('salary', 'Salary', 'income', '#23c78b', [100, 120], 220, 110)],
            expenseRows: [tableRow('food', 'Food', 'expense', '#ff6f91', [50, 40], 90, 45)],
            debtRows: [tableRow('owed-by-me', 'I owe', 'debt', '#ff6f91', [20, 10], 10, 15)],
            incomeSummary: summary([100, 120], 220, 110),
            expenseSummary: summary([50, 40], 90, 45),
            debtSummary: summary([20, 10], 10, 15),
        });
        component.activeView.set('tables');

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelectorAll('.analytics-table')).toHaveLength(3);
        expect(host.textContent ?? '').toContain('I owe');
        expect(host.querySelectorAll('.analytics-table tfoot tr')).toHaveLength(3);
        expect(
            host.querySelectorAll('.analytics-table [data-testid="month-average"]'),
        ).toHaveLength(3);
    });

    it('applies tag chart limit settings to bars', () => {
        fixture.componentRef.setInput(
            'tagExpenses',
            Array.from({ length: 8 }, (_, index) =>
                category(`tag-${index}`, `Tag ${index}`, 100 - index, '#67a6c1'),
            ),
        );

        component.setTagChartType('bar');
        component.setTagChartLimit('5');

        expect(component.tagExpenseLabels()).toHaveLength(5);
    });
});

function category(
    id: string,
    name: string,
    amountValue: number,
    color: string,
    type: 'income' | 'expense' = 'expense',
) {
    return {
        id,
        name,
        amount: `${amountValue}`,
        amountValue,
        progress: 50,
        color,
        type,
        tone: type === 'income' ? ('good' as const) : ('warning' as const),
        isSystem: false,
    };
}

function tableRow(
    id: string,
    name: string,
    type: 'income' | 'expense' | 'debt',
    color: string,
    values: ReadonlyArray<number>,
    totalValue: number,
    averageValue: number,
) {
    return {
        id,
        name,
        color,
        type,
        cells: values.map((value, index) => ({
            label: index === 0 ? 'Jan' : 'Feb',
            value,
            formattedValue: `${value} Br`,
        })),
        totalValue,
        formattedTotal: `${totalValue} Br`,
        averageValue,
        formattedAverage: `${averageValue} Br`,
    };
}

function summary(values: ReadonlyArray<number>, totalValue: number, averageValue: number) {
    return {
        cells: values.map((value, index) => ({
            label: index === 0 ? 'Jan' : 'Feb',
            value,
            formattedValue: `${value} Br`,
        })),
        totalValue,
        formattedTotal: `${totalValue} Br`,
        averageValue,
        formattedAverage: `${averageValue} Br`,
    };
}
