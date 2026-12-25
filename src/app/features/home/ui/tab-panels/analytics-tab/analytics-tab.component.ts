import { DOCUMENT } from '@angular/common';
import { SavingsSummaryComponent } from '../../components/savings-summary/savings-summary.component';
import { TransferSummaryComponent } from '../../components/transfer-summary/transfer-summary.component';
import { TransferAccountSummary } from '../../home-transfer-summary';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    output,
    signal,
} from '@angular/core';
import {
    MS_ANALYTICS_CHART_COLORS,
    MS_CATEGORY_COLORS,
} from '../../../../../shared/theme/theme-colors';
import { AnalyticsMonthTableComponent } from '../../components/analytics-month-table/analytics-month-table.component';
import { AnalyticsDailyExpensesComponent } from '../../components/analytics-daily-expenses/analytics-daily-expenses.component';
import {
    AnalyticsOverviewPanelComponent,
    AnalyticsViewId,
    AnalyticsViewOption,
} from '../../components/analytics-overview-panel/analytics-overview-panel.component';
import { ExpensePlanComponent } from '../../components/expense-plan/expense-plan.component';
import { ChartCardComponent } from '../../components/chart-card/chart-card.component';
import { MsSelectOption, SelectComponent } from '../../../../../shared/ui/select/select';
import { TransactionResponse } from '../../../data-access/home-api.models';
import {
    AccountBalanceItem,
    AnalyticsCategoryMonthTable,
    AnalyticsDailyExpenses,
    HomeChartDataset,
    HomeChartType,
    AnalyticsMetricCard,
    AnalyticsSeriesPoint,
    AnalyticsStackedPoint,
    CategoryBreakdownItem,
} from '../../home-page.models';
import {
    AnalyticsTagChartLimit,
    breakdownLabels,
    buildBreakdownDataset,
    buildNetCashFlowDataset,
    buildStackedIncomeExpenseDatasets,
    buildValueDataset,
    chartLabels,
    isTagChartLimit,
    selectLimitedBreakdownItems,
} from './analytics-tab.helpers';
import { createTransactionsCsvExport } from './analytics-csv-export.utils';
import {
    DebtDetailItem,
    DebtDetailSelection,
    DebtDetailsComponent,
} from '../../components/debt-details/debt-details.component';

@Component({
    selector: 'ms-analytics-tab',
    standalone: true,
    imports: [
        AnalyticsDailyExpensesComponent,
        ChartCardComponent,
        ExpensePlanComponent,
        AnalyticsMonthTableComponent,
        AnalyticsOverviewPanelComponent,
        SelectComponent,
        DebtDetailsComponent,
        SavingsSummaryComponent,
        TransferSummaryComponent,
    ],
    templateUrl: './analytics-tab.component.html',
    styleUrls: [
        './analytics-tab.component.css',
        './analytics-tab.part-2.css',
        './analytics-tab.part-3.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalyticsTabComponent {
    private readonly document = inject(DOCUMENT);
    readonly annualOperationsPresent = computed(() =>
        this.incomeVsExpense().some((month) => month.income !== 0 || month.expense !== 0),
    );

    metrics = input.required<ReadonlyArray<AnalyticsMetricCard>>();
    incomeVsExpense = input.required<ReadonlyArray<AnalyticsStackedPoint>>();
    categoryMonthTable = input.required<AnalyticsCategoryMonthTable>();
    expenseCategories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    incomeCategories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    monthlyExpenses = input.required<ReadonlyArray<AnalyticsSeriesPoint>>();
    dailyExpenses = input<AnalyticsDailyExpenses | null>(null);
    balanceDynamics = input.required<ReadonlyArray<AnalyticsSeriesPoint>>();
    yearBalancesReady = input(true);
    transferIncome = input.required<ReadonlyArray<AnalyticsSeriesPoint>>();
    transferExpense = input<ReadonlyArray<AnalyticsSeriesPoint>>([]);
    currencyCode = input('');
    transferAccounts = input<ReadonlyArray<TransferAccountSummary>>([]);
    tagExpenses = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    topExpenses = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    accountOptions = input.required<ReadonlyArray<MsSelectOption>>();
    selectedAccountId = input.required<string>();
    selectedMonth = input.required<Date>();
    transactions = input.required<ReadonlyArray<TransactionResponse>>();
    accounts = input<ReadonlyArray<AccountBalanceItem>>([]);
    yearTransactions = input<ReadonlyArray<TransactionResponse>>([]);
    planCurrency = input('BYN');
    accountRates = input<ReadonlyMap<string, number>>(new Map());
    transactionsLoading = input(false);
    debtDetails = input<ReadonlyArray<DebtDetailItem>>([]);
    readonly selectedDebtDetail = signal<DebtDetailSelection | null>(null);

    accountChange = output<string>();
    viewChange = output<AnalyticsViewId>();
    readonly activeView = signal<AnalyticsViewId>('monthly');
    readonly selectedTagExpenseId = signal('all');
    readonly tagChartType = signal<HomeChartType>('doughnut');
    readonly tagChartLimit = signal<AnalyticsTagChartLimit>('10');

    readonly analyticsViews: ReadonlyArray<AnalyticsViewOption> = [
        { id: 'monthly', label: 'Месяц', icon: 'calendar_month' },
        { id: 'plan', label: 'План', icon: 'savings' },
        { id: 'yearly', label: 'Год', icon: 'query_stats' },
        { id: 'tables', label: 'Таблицы', icon: 'table_chart' },
    ];
    readonly tagChartTypeOptions: ReadonlyArray<MsSelectOption> = [
        { value: 'bar', label: 'Столбцы' },
        { value: 'doughnut', label: 'Кольцо' },
    ];
    readonly tagChartLimitOptions: ReadonlyArray<MsSelectOption> = [
        { value: '5', label: 'Топ 5' },
        { value: '10', label: 'Топ 10' },
        { value: '15', label: 'Топ 15' },
        { value: 'all', label: 'Все' },
    ];

    exportTransactionsCsv(): void {
        if (!this.transactions().length) {
            return;
        }

        const accountLabel =
            this.accountOptions().find((option) => option.value === this.selectedAccountId())
                ?.label ?? 'all';
        const exportFile = createTransactionsCsvExport(
            this.transactions(),
            this.selectedMonth(),
            accountLabel,
        );
        const urlApi = this.document.defaultView?.URL;

        if (!urlApi || typeof urlApi.createObjectURL !== 'function') {
            return;
        }

        const objectUrl = urlApi.createObjectURL(
            new Blob([exportFile.content], { type: 'text/csv;charset=utf-8' }),
        );
        const link = this.document.createElement('a');
        link.href = objectUrl;
        link.download = exportFile.fileName;
        link.hidden = true;
        this.document.body.appendChild(link);

        try {
            link.click();
        } finally {
            link.remove();
            urlApi.revokeObjectURL(objectUrl);
        }
    }

    readonly incomeVsExpenseLabels = computed(() => chartLabels(this.incomeVsExpense()));
    readonly incomeVsExpenseDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildStackedIncomeExpenseDatasets(
            this.incomeVsExpense(),
            { income: 'Доходы', expense: 'Расходы' },
            {
                income: MS_ANALYTICS_CHART_COLORS.income,
                expense: MS_ANALYTICS_CHART_COLORS.expense,
            },
        ),
    );

    readonly visibleExpenseCategories = computed(() =>
        [...this.expenseCategories()].sort((a, b) => b.amountValue - a.amountValue),
    );
    readonly expenseCategoryLabels = computed(() =>
        breakdownLabels(this.visibleExpenseCategories()),
    );
    readonly expenseCategoryDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildBreakdownDataset(
            'Расходы',
            this.visibleExpenseCategories(),
            MS_ANALYTICS_CHART_COLORS.expense,
            MS_CATEGORY_COLORS,
        ),
    );

    readonly visibleIncomeCategories = computed(() =>
        [...this.incomeCategories()].sort((a, b) => b.amountValue - a.amountValue),
    );
    readonly incomeCategoryLabels = computed(() => breakdownLabels(this.visibleIncomeCategories()));
    readonly incomeCategoryDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildBreakdownDataset(
            'Доходы',
            this.visibleIncomeCategories(),
            MS_ANALYTICS_CHART_COLORS.income,
            MS_CATEGORY_COLORS,
        ),
    );

    readonly monthlyCashFlowLabels: ReadonlyArray<string> = ['Доходы', 'Расходы'];
    readonly monthlyCashFlowDatasets = computed<ReadonlyArray<HomeChartDataset>>(() => [
        {
            label: 'Сумма',
            data: [
                sumBreakdownValues(this.incomeCategories()),
                sumBreakdownValues(this.expenseCategories()),
            ],
            color: MS_ANALYTICS_CHART_COLORS.balance,
            colors: [MS_ANALYTICS_CHART_COLORS.income, MS_ANALYTICS_CHART_COLORS.expense],
        },
    ]);

    readonly monthlyExpenseLabels = computed(() => chartLabels(this.monthlyExpenses()));
    readonly monthlyExpenseDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildValueDataset('Расходы', this.monthlyExpenses(), MS_ANALYTICS_CHART_COLORS.expense),
    );

    readonly balanceDynamicsLabels = computed(() => chartLabels(this.balanceDynamics()));
    readonly balanceDynamicsDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildValueDataset(
            'Баланс',
            this.balanceDynamics(),
            MS_ANALYTICS_CHART_COLORS.balance,
            true,
        ),
    );

    readonly transferIncomeLabels = computed(() => chartLabels(this.transferIncome()));
    readonly transferIncomeDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildValueDataset(
            'Переводы на счёт',
            this.transferIncome(),
            MS_ANALYTICS_CHART_COLORS.balance,
        ),
    );

    readonly netCashFlowLabels = computed(() => chartLabels(this.incomeVsExpense()));
    readonly transferComparisonDatasets = computed<ReadonlyArray<HomeChartDataset>>(() => [
        ...buildValueDataset('Поступило', this.transferIncome(), MS_ANALYTICS_CHART_COLORS.balance),
        ...buildValueDataset(
            'Отправлено',
            this.transferExpense(),
            MS_ANALYTICS_CHART_COLORS.expense,
        ),
    ]);
    readonly netCashFlowDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildNetCashFlowDataset(
            this.incomeVsExpense(),
            'Чистый поток',
            MS_ANALYTICS_CHART_COLORS.balance,
        ),
    );

    readonly tagExpenseOptions = computed<ReadonlyArray<MsSelectOption>>(() => [
        { value: 'all', label: 'Все теги' },
        ...this.tagExpenses().map((item) => ({
            value: item.id,
            label: item.name,
            color: item.color,
        })),
    ]);
    readonly selectedTagExpenses = computed(() =>
        selectLimitedBreakdownItems(this.tagExpenses(), this.selectedTagExpenseId(), 'all'),
    );
    readonly visibleTagExpenses = computed(() =>
        selectLimitedBreakdownItems(
            this.tagExpenses(),
            this.selectedTagExpenseId(),
            this.tagChartType() === 'doughnut' ? 'all' : this.tagChartLimit(),
        ),
    );
    readonly tagExpenseLabels = computed(() => breakdownLabels(this.visibleTagExpenses()));
    readonly tagExpenseDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildBreakdownDataset(
            'Теги',
            this.visibleTagExpenses(),
            MS_ANALYTICS_CHART_COLORS.tags,
            MS_CATEGORY_COLORS,
        ),
    );

    readonly topExpenseLabels = computed(() => breakdownLabels(this.topExpenses()));
    readonly topExpenseDatasets = computed<ReadonlyArray<HomeChartDataset>>(() =>
        buildBreakdownDataset(
            'Топ расходов',
            this.topExpenses(),
            MS_ANALYTICS_CHART_COLORS.topExpenses,
            MS_CATEGORY_COLORS,
        ),
    );

    setTagChartType(value: string): void {
        if (value === 'bar' || value === 'doughnut') {
            this.tagChartType.set(value);
        }
    }

    setTagChartLimit(value: string): void {
        if (isTagChartLimit(value)) {
            this.tagChartLimit.set(value);
        }
    }

    setActiveView(value: AnalyticsViewId): void {
        this.activeView.set(value);
        this.viewChange.emit(value);
    }
}

function sumBreakdownValues(items: ReadonlyArray<CategoryBreakdownItem>): number {
    return items.reduce((sum, item) => sum + item.amountValue, 0);
}
