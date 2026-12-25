import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
    Observable,
    Subject,
    catchError,
    concatMap,
    finalize,
    forkJoin,
    from,
    map,
    mergeMap,
    of,
    reduce,
    shareReplay,
    switchMap,
    takeUntil,
    tap,
    toArray,
} from 'rxjs';
import {
    AccountResponse,
    CategoryResponse,
    CategoryType,
    CurrentUserResponse,
    MonthBalanceResponse,
    PagedResponse,
    TagCategoryResponse,
    TagDetailsResponse,
    TagResponse,
    TransactionResponse,
} from '../data-access/home-api.models';
import { HomeApiService } from '../data-access/home-api.service';
import { HomeDataLoader, ExchangeRateMap, loadAllPages } from '../data-access/home-data-loader';
import {
    AccountSortMode,
    readStoredAccountSortMode,
    sortAccountsForDisplay,
    writeStoredAccountSortMode,
} from './home-account-order.utils';
import { DebtDetailItem } from './components/debt-details/debt-details.component';
import type { AnalyticsViewId } from './components/analytics-overview-panel/analytics-overview-panel.component';
import { AuthStore } from '../../auth/data-access/auth.store';
import { PrivateDataCache, privateCacheGeneration } from '../../../core/cache/private-data-cache';
import {
    buildAnalyticsDailyExpenses,
    indexCategoryMonthAmounts,
    indexTransactionsByMonth,
} from './home-analytics-index';
import { summarizeAccountTransfers } from './home-transfer-summary';
import { nextAccountColor } from './home-account-colors';
import { MsSelectOption } from '../../../shared/ui/select/select';
import {
    AccountArchiveState,
    AccountBalanceItem,
    AnalyticsMetricCard,
    AnalyticsCategoryMonthRow,
    AnalyticsCategoryMonthSummary,
    AnalyticsCategoryMonthTable,
    AnalyticsSeriesPoint,
    AnalyticsStackedPoint,
    CategoryBreakdownItem,
    CategoryEdit,
    HomeSummaryCard,
    HomeTabId,
    TagGroupItem,
    TransactionDraft,
    TransactionItem,
    TransferDraft,
    TransferRateDraft,
} from './home-page.models';
import { ACCOUNT_COLORS, CATEGORY_COLORS, CURRENCY_OPTIONS } from './home-page.constants';
import { getApiFieldError, readApiError, toFriendlyApiError } from '../../../core/api-error.utils';
import {
    addMonths,
    apiDateMonthKey,
    apiMonthKey,
    compactMonthLabel,
    getYearMonths,
    monthKey,
    monthLabel,
    startOfMonth,
    startOfYear,
    toApiDate,
    toApiDateTime,
    toApiDateTimeInputValue,
    toIsoDateTimeLocal,
} from './home-date.utils';
import { formatMoney, safeText } from './home-formatters';
import { resolveHexColor, safeHexColor } from './home-color.utils';
import {
    findMissingBalanceMonths,
    getMonthBalanceCacheKey,
    mergeMonthBalanceCache,
} from './home-balance-cache.utils';
import { calculateTransferReceiveAmount, isPositiveFiniteAmount } from './home-amount.utils';
import { calculateAccountMonthActivity } from './home-account-activity';
import {
    readDefaultTransactionType,
    writeDefaultTransactionType,
    TransactionType,
} from './home-transaction-type-preference';
import {
    TRANSACTION_PAGE_SIZE_OPTIONS,
    normalizeTransactionPageSize,
    readStoredTransactionPageSize,
    writeStoredTransactionPageSize,
} from './home-transaction-page-size-storage.utils';
import {
    createEmptyTransactionPage,
    mapTransactionPagination,
} from './home-transaction-pagination.utils';
import {
    DebtCategoryKind,
    DebtSummary,
    calculateDebtSummary,
    calculateDebtTotalsUntilMonth,
    calculateOutstandingDebt,
    isDebtCategoryName,
    resolveDebtCategoryKind,
} from './home-debt.utils';
import {
    CategoryMoveDirection,
    CategorySortMode,
    moveCategoryPriority,
    normalizePriorityIds,
    readStoredCategorySortMode,
    sortCategoriesForDisplay,
    writeStoredCategorySortMode,
} from './home-category-order.utils';
import {
    categoryTotals,
    formatUnconvertedAmounts,
    groupTransactionAmounts,
    isExpenseOperationTransaction,
    isExpenseCategory,
    isExpenseTransaction,
    isIncomeOperationTransaction,
    mapAccount,
    mapCategories,
    mapTags,
    mapTransaction,
} from './home-page.mappers';

const FRIENDLY_LOAD_ERROR_MESSAGE =
    'Не получилось загрузить данные. Проверьте подключение и попробуйте ещё раз.';
const PRIMARY_ACCOUNT_NAME = 'Основной счёт';
const PRIMARY_ACCOUNT_NAME_KEY = normalizeAccountName(PRIMARY_ACCOUNT_NAME);
const APPLICATION_CURRENCY_STORAGE_KEY = 'msaver:application-currency';
const ALL_ACCOUNTS_BALANCE_ID = 'all';
const SUPPORTED_CURRENCY_CODES = new Set(CURRENCY_OPTIONS.map((option) => option.value));

function operationType(transaction: TransactionResponse): 'income' | 'expense' | null {
    if (isIncomeOperationTransaction(transaction)) return 'income';
    if (isExpenseOperationTransaction(transaction)) return 'expense';
    return null;
}

function knownAmount(value: number): number {
    return Number.isFinite(value) ? value : 0;
}

function normalizeAccountName(value: string): string {
    return value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

function isPrimaryAccountResponse(account: AccountResponse): boolean {
    return (
        account.isPrimary === true ||
        (account.isPrimary === undefined &&
            normalizeAccountName(account.name) === PRIMARY_ACCOUNT_NAME_KEY)
    );
}

function toSupportedCurrencyCode(value: string): string | null {
    const nextCode = value.trim().toUpperCase();

    return SUPPORTED_CURRENCY_CODES.has(nextCode) ? nextCode : null;
}

interface ApplicationCurrencyStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

function getBrowserApplicationCurrencyStorage(): ApplicationCurrencyStorage | null {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

function readStoredApplicationCurrencyCode(
    storage: ApplicationCurrencyStorage | null = getBrowserApplicationCurrencyStorage(),
): string | null {
    try {
        const value = storage?.getItem(APPLICATION_CURRENCY_STORAGE_KEY);

        return value ? toSupportedCurrencyCode(value) : null;
    } catch {
        return null;
    }
}

function writeStoredApplicationCurrencyCode(
    currencyCode: string,
    storage: ApplicationCurrencyStorage | null = getBrowserApplicationCurrencyStorage(),
): void {
    const nextCode = toSupportedCurrencyCode(currencyCode);

    if (!nextCode) {
        return;
    }

    try {
        storage?.setItem(APPLICATION_CURRENCY_STORAGE_KEY, nextCode);
    } catch {
        return;
    }
}

interface TransactionHistoryPayload {
    yearTransactions: TransactionResponse[];
    priorDebtTransactions: TransactionResponse[];
}

interface DashboardPayload extends TransactionHistoryPayload {
    accounts: AccountResponse[];
    currentUser: CurrentUserResponse & { applicationCurrencyCode: string };
    transactionPage: PagedResponse<TransactionResponse>;
    yearBalances: MonthBalanceResponse[];
    exchangeRatesByAccountId: Map<string, number>;
    categories?: CategoryResponse[];
}

function isDashboardPayload(value: DashboardPayload | null): value is DashboardPayload {
    return (
        !!value &&
        Array.isArray(value.accounts) &&
        Array.isArray(value.yearTransactions) &&
        Array.isArray(value.priorDebtTransactions) &&
        Array.isArray(value.yearBalances) &&
        Array.isArray(value.transactionPage?.items) &&
        typeof value.currentUser?.applicationCurrencyCode === 'string' &&
        value.exchangeRatesByAccountId instanceof Map
    );
}

@Injectable()
export class HomeDashboardStore {
    private readonly homeApi = inject(HomeApiService);
    private readonly dataLoader = inject(HomeDataLoader);
    private readonly auth = inject(AuthStore);
    private readonly cache = inject(PrivateDataCache);
    readonly cachedDataAt = signal<number | null>(null);
    readonly historyReady = signal(false);
    readonly balancesReady = signal(false);
    readonly ratesReady = signal(false);
    readonly summaryReady = computed(
        () => this.historyReady() && this.balancesReady() && this.ratesReady(),
    );
    readonly exchangeRateNotice = computed(() => {
        const rates = this.exchangeRatesByAccountId() as ExchangeRateMap;
        const currency = this.applicationCurrencyCode();
        const missingCurrencies = new Set(
            [...this.accountResponses(), ...this.historyRateAccounts()]
                .filter(
                    (account) =>
                        account.currencyCode !== currency &&
                        !Number.isFinite(rates.get(account.id)),
                )
                .map((account) => account.currencyCode),
        );
        if (this.ratesReady() && missingCurrencies.size) {
            return `Курс для ${[...missingCurrencies].sort().join(', ')} недоступен. Итоги операций неполные. Исходные суммы доступны в истории.`;
        }
        if (rates.isStale)
            return (
                'Используются последние сохранённые курсы' +
                (rates.updatedAtUtc
                    ? ' от ' + new Date(rates.updatedAtUtc).toLocaleDateString('ru-RU')
                    : '') +
                '. Обновление источника временно недоступно.'
            );
        return '';
    });
    private readonly destroyRef = inject(DestroyRef);
    private readonly initialTransactionPageSize = readStoredTransactionPageSize();

    readonly activeTab = signal<HomeTabId>('overview');
    private analyticsView: AnalyticsViewId = 'monthly';
    readonly selectedMonth = signal(startOfMonth(new Date()));
    readonly selectedAccountId = signal('all');
    readonly accountsSelectedAccountId = signal('all');
    readonly analyticsSelectedAccountId = signal('all');
    readonly balanceDisplayAccountId = signal<string | null>(null);
    readonly searchQuery = signal('');
    readonly accountSearchQuery = signal('');
    readonly categorySearchQuery = signal('');
    readonly isLoading = signal(false);
    readonly isSaving = signal(false);
    readonly isTransferRateLoading = signal(false);
    readonly hasLoaded = signal(false);
    readonly errorMessage = signal('');
    readonly accountNameError = signal('');
    readonly primaryAccountError = signal('');
    readonly accountEditError = signal('');
    readonly accountEditRevision = signal(0);
    readonly categorySaveError = signal('');
    readonly categorySaveRevision = signal(0);
    readonly tagCreateError = signal('');
    readonly tagCreateRevision = signal(0);
    readonly transferRateError = signal('');
    readonly isTransactionDialogOpen = signal(false);
    readonly editingTransactionId = signal<string | null>(null);
    readonly isEditingTransaction = computed(() => this.editingTransactionId() !== null);
    readonly transactionPageSize = signal(this.initialTransactionPageSize);
    readonly transactionPagination = signal(
        mapTransactionPagination(createEmptyTransactionPage(this.initialTransactionPageSize)),
    );
    readonly transactionPageSizeOptions: ReadonlyArray<MsSelectOption> =
        TRANSACTION_PAGE_SIZE_OPTIONS.map((size) => ({
            value: size.toString(),
            label: size.toString(),
        }));
    readonly newAccountName = signal('');
    readonly lastCreatedAccountId = signal<string | null>(null);
    readonly accountArchive = signal<AccountArchiveState | null>(null);
    readonly newAccountCurrency = signal('BYN');
    readonly newAccountInitialBalance = signal(0);
    readonly accountSortMode = signal<AccountSortMode>(readStoredAccountSortMode());
    readonly categorySortMode = signal<CategorySortMode>(readStoredCategorySortMode());
    readonly defaultTransactionType = signal<TransactionType>(
        readDefaultTransactionType(this.auth.userId()),
    );
    readonly categoryPriorityIds = signal<ReadonlyArray<string>>([]);
    readonly newIncomeCategory = signal('');
    readonly newExpenseCategory = signal('');
    readonly newIncomeCategoryColor = signal(CATEGORY_COLORS[0]);
    readonly newExpenseCategoryColor = signal(CATEGORY_COLORS[2] ?? CATEGORY_COLORS[0]);
    readonly newTagGroup = signal('');
    readonly newTagGroupColor = signal(CATEGORY_COLORS[1] ?? CATEGORY_COLORS[0]);
    readonly transferDraft = signal<TransferDraft>({
        fromAccountId: '',
        toAccountId: '',
        amount: 0,
        rate: null,
        description: '',
    });
    readonly transactionDraft = signal<TransactionDraft>(this.getEmptyTransactionDraft());

    private readonly accountResponses = signal<AccountResponse[]>([]);
    private readonly accountsById = computed(
        () => new Map(this.accountResponses().map((account) => [account.id, account])),
    );
    private readonly accountEdits = new Map<
        string,
        { name: string; color: string | null; revision: number }
    >();
    private readonly categoryResponses = signal<CategoryResponse[]>([]);
    private readonly tagDetailsResponses = signal<TagDetailsResponse[]>([]);
    private readonly transactionResponses = signal<TransactionResponse[]>([]);
    private descriptionRevision = 0;
    private readonly descriptionEdits = new Map<
        string,
        { description: string; revision: number }
    >();
    private readonly yearTransactionResponses = signal<TransactionResponse[]>([]);
    readonly allYearTransactions = this.yearTransactionResponses.asReadonly();
    private readonly priorDebtTransactionResponses = signal<TransactionResponse[]>([]);
    private readonly debtTransactionResponses = computed(() => [
        ...this.priorDebtTransactionResponses(),
        ...this.yearTransactionResponses(),
    ]);
    private readonly historyRateAccounts = computed(() => {
        const accounts = new Map<string, TransactionResponse['account']>();
        for (const { account } of this.debtTransactionResponses())
            accounts.set(account.id, account);
        return [...accounts.values()];
    });
    private readonly yearBalanceResponses = signal<MonthBalanceResponse[]>([]);
    private readonly transactionPageMonthKey = signal<string | null>(null);
    private readonly exchangeRatesByAccountId = signal(new Map<string, number>());
    readonly accountRates = this.exchangeRatesByAccountId.asReadonly();
    private readonly applicationCurrencyCodeSignal = signal('BYN');
    private readonly hasLoadedTagDetails = signal(false);
    private hasLoadedCategories = false;
    private isCategoryDataLoading = false;
    private categoryListRequest: Observable<CategoryResponse[]> | null = null;
    private isTagDetailsLoading = false;
    readonly isYearTransactionsLoading = signal(false);
    private shouldRefreshTagDetailsAfterLoad = false;
    private areYearTransactionsStale = false;
    private readonly optimisticTagCategoryIds = new Map<string, ReadonlyArray<string>>();
    private isDestroyed = false;
    private loadingYearBalanceYear: number | null = null;
    private readonly balanceRequests = new Map<string, Observable<MonthBalanceResponse>>();
    private readonly resetBalanceRequests = new Subject<void>();
    private journalNeedsRefresh = false;
    private dashboardLoadRequestId = 0;
    private yearBalanceRequestId = 0;
    private selectedMonthBalanceRequestId = 0;
    private accountDataRequestId = 0;
    private balanceReadVersion = 0;
    private balanceReadPending = false;
    // Undefined uses the initial account snapshot. Null means a monetary change invalidated it.
    private readonly transferBalances = signal<ReadonlyMap<string, number> | null | undefined>(undefined);
    private applicationExchangeRatesRequestId = 0;
    private pendingApplicationCurrencyCode: string | null = null;
    private categoryReloadRequestId = 0;
    private currentTransactionPageRequestId = 0;
    private selectedYearTransactionsRequestId = 0;
    private transferRateRequestId = 0;

    readonly monthLabel = computed(() => monthLabel(this.selectedMonth()));
    readonly applicationCurrencyCode = computed(() => this.applicationCurrencyCodeSignal());
    readonly isServerEmpty = computed(() => !!this.errorMessage() && !this.hasLoaded());
    readonly needsAccountSetup = computed(
        () => this.hasLoaded() && !this.errorMessage() && this.accountResponses().length === 0,
    );
    readonly selectedMonthBalanceByAccountId = computed(() => {
        const selected = this.selectedMonth();
        const key = monthKey(selected);

        return new Map(
            this.yearBalanceResponses()
                .filter((balance) => apiMonthKey(balance.year, balance.month) === key)
                .map((balance) => [balance.accountId, balance] as const),
        );
    });
    readonly hasSelectedMonthBalances = computed(() => {
        const accounts = this.accountResponses();

        if (!accounts.length) {
            return true;
        }

        const balancesByAccountId = this.selectedMonthBalanceByAccountId();

        return accounts.every((account) => balancesByAccountId.has(account.id));
    });

    readonly accounts = computed<AccountBalanceItem[]>(() =>
        this.sortAccounts(this.accountResponses()).map((account, index) =>
            mapAccount(
                { ...account, isPrimary: isPrimaryAccountResponse(account) },
                index,
                this.selectedMonthBalanceByAccountId().get(account.id),
                { useCurrentBalanceFallback: !this.hasLoaded(), transferBalances: this.transferBalances() },
            ),
        ),
    );
    readonly accountOrderItems = computed(() => {
        const byId = new Map(this.accounts().map((account) => [account.id, account]));
        return sortAccountsForDisplay(this.accountResponses(), 'priority').map(
            (account) => byId.get(account.id)!,
        );
    });
    readonly primaryAccount = computed(
        () => this.accounts().find((account) => account.isPrimary) ?? this.accounts()[0],
    );
    readonly visibleAccounts = computed(() =>
        this.accounts().filter(
            (item) =>
                this.accountsSelectedAccountId() === 'all' ||
                item.id === this.accountsSelectedAccountId(),
        ),
    );
    readonly accountList = computed(() =>
        this.filterByQuery(
            this.visibleAccounts(),
            (item) => `${item.name} ${item.currencyCode} ${item.currencyLabel}`,
            this.accountSearchQuery(),
        ),
    );
    readonly orderedCategoryResponses = computed(() =>
        sortCategoriesForDisplay(
            this.categoryResponses(),
            this.categoryPriorityIds(),
            this.categorySortMode(),
        ),
    );
    readonly transactions = computed<TransactionItem[]>(() => {
        const selectedMonthKey = monthKey(this.selectedMonth());

        if (this.transactionPageMonthKey() !== selectedMonthKey) {
            return [];
        }

        return this.transactionResponses()
            .filter(
                (transaction) => this.transactionMonthKey(transaction.date) === selectedMonthKey,
            )
            .map((transaction) => mapTransaction(this.withCurrentAccountDetails(transaction)));
    });
    readonly selectedYearTransactions = computed(() => {
        const selectedAccountId = this.analyticsSelectedAccountId();

        if (selectedAccountId === 'all') {
            return this.yearTransactionResponses();
        }

        return this.yearTransactionResponses().filter(
            (transaction) => transaction.account.id === selectedAccountId,
        );
    });
    private readonly transactionsByMonth = computed(() =>
        indexTransactionsByMonth(this.selectedYearTransactions()),
    );
    private readonly categoryMonthAmounts = computed(() =>
        indexCategoryMonthAmounts(this.selectedYearTransactions(), (transaction) =>
            this.convertAnalyticsTransactionAmount(transaction),
        ),
    );
    readonly selectedMonthTransactions = computed(() => {
        const key = monthKey(this.selectedMonth());

        return this.yearTransactionResponses().filter(
            (transaction) => this.transactionMonthKey(transaction.date) === key,
        );
    });
    readonly analyticsMonthTransactions = computed(() => {
        const key = monthKey(this.selectedMonth());

        return this.selectedYearTransactions()
            .filter((transaction) => this.transactionMonthKey(transaction.date) === key)
            .map((transaction) => this.withCurrentAccountDetails(transaction));
    });
    readonly accountMonthActivity = computed(() =>
        this.historyReady() && this.hasSelectedMonthBalances()
            ? calculateAccountMonthActivity(
                  [...this.selectedMonthBalanceByAccountId().values()],
                  this.selectedMonthTransactions(),
              )
            : null,
    );
    readonly filteredTransactions = computed(() => this.transactions());
    readonly analyticsCurrencyCode = computed(() => {
        const selectedAccountId = this.analyticsSelectedAccountId();

        if (selectedAccountId === 'all') {
            return this.applicationCurrencyCode();
        }

        return (
            this.accounts().find((account) => account.id === selectedAccountId)?.currencyCode ??
            this.applicationCurrencyCode()
        );
    });
    readonly incomeCategories = computed<CategoryBreakdownItem[]>(() =>
        mapCategories(
            this.orderedCategoryResponses(),
            this.selectedMonthTransactions().filter((transaction) =>
                isIncomeOperationTransaction(transaction),
            ),
            'income',
            this.applicationCurrencyCode(),
            (transaction) => this.convertTransactionAmount(transaction),
        ),
    );
    readonly expenseCategories = computed<CategoryBreakdownItem[]>(() =>
        mapCategories(
            this.orderedCategoryResponses(),
            this.selectedMonthTransactions().filter((transaction) =>
                isExpenseOperationTransaction(transaction),
            ),
            'expense',
            this.applicationCurrencyCode(),
            (transaction) => Math.abs(this.convertTransactionAmount(transaction)),
        ),
    );
    readonly analyticsIncomeCategories = computed<CategoryBreakdownItem[]>(() =>
        mapCategories(
            this.orderedCategoryResponses(),
            this.analyticsMonthTransactions().filter((transaction) =>
                isIncomeOperationTransaction(transaction),
            ),
            'income',
            this.analyticsCurrencyCode(),
            (transaction) => Math.abs(this.convertAnalyticsTransactionAmount(transaction)),
            { includeDebtCategories: false },
        ),
    );
    readonly analyticsExpenseCategories = computed<CategoryBreakdownItem[]>(() =>
        mapCategories(
            this.orderedCategoryResponses(),
            this.analyticsMonthTransactions().filter((transaction) =>
                isExpenseOperationTransaction(transaction),
            ),
            'expense',
            this.analyticsCurrencyCode(),
            (transaction) => Math.abs(this.convertAnalyticsTransactionAmount(transaction)),
            { includeDebtCategories: false },
        ),
    );
    readonly filteredIncomeCategories = computed(() =>
        this.filterByQuery(
            this.incomeCategories(),
            (item) => item.name,
            this.categorySearchQuery(),
        ),
    );
    readonly filteredExpenseCategories = computed(() =>
        this.filterByQuery(
            this.expenseCategories(),
            (item) => item.name,
            this.categorySearchQuery(),
        ),
    );
    readonly allCategoryOptions = computed<MsSelectOption[]>(() =>
        this.orderedCategoryResponses()
            .filter((category) => category.type === 'Credit' || category.type === 'Debit')
            .map((category) => ({
                value: category.id,
                label: category.name,
                color: safeHexColor(category.color, CATEGORY_COLORS[0]),
            })),
    );
    readonly tagGroups = computed<TagGroupItem[]>(() => mapTags(this.tagDetailsResponses()));
    readonly filteredTagGroups = computed(() =>
        this.filterByQuery(
            this.tagGroups(),
            (item) => `${item.name} ${item.categories.map((category) => category.name).join(' ')}`,
            this.categorySearchQuery(),
        ),
    );
    readonly toolbarAccountOptions = computed<MsSelectOption[]>(() => [
        { value: 'all', label: 'Все счета' },
        ...this.accounts().map((account) => ({ value: account.id, label: account.name })),
    ]);
    readonly accountOptions = computed<MsSelectOption[]>(() =>
        this.accounts().map((account) => ({
            value: account.id,
            label: `${account.name} (${account.currencyLabel})`,
        })),
    );
    readonly selectedBalanceDisplayAccountId = computed(() =>
        this.resolveBalanceDisplayAccountId(this.balanceDisplayAccountId()),
    );
    readonly balanceDisplayOptions = computed<MsSelectOption[]>(() => [
        {
            value: ALL_ACCOUNTS_BALANCE_ID,
            label: 'Все счета',
            description: `Сумма в ${this.applicationCurrencyCode()}`,
        },
        ...this.accounts().map((account) => ({
            value: account.id,
            label: account.name,
            description: account.currencyLabel,
            color: account.color,
        })),
    ]);
    readonly incomeCategoryOptions = computed<MsSelectOption[]>(() =>
        this.transactionCategoryOptions('Credit'),
    );
    readonly expenseCategoryOptions = computed<MsSelectOption[]>(() =>
        this.transactionCategoryOptions('Debit'),
    );
    readonly totalBalance = computed(() =>
        this.accounts()
            .filter(
                (account) =>
                    this.analyticsSelectedAccountId() === 'all' ||
                    account.id === this.analyticsSelectedAccountId(),
            )
            .reduce(
                (sum, account) =>
                    sum + this.convertAnalyticsAccountAmount(account.id, account.balanceValue),
                0,
            ),
    );
    readonly accountSummaryBalance = computed(() =>
        this.accounts().reduce(
            (sum, account) => sum + this.convertAccountAmount(account.id, account.balanceValue),
            0,
        ),
    );
    readonly accountSummaryBalanceLabel = computed(() =>
        this.hasSelectedMonthBalances()
            ? formatMoney(this.accountSummaryBalance(), this.applicationCurrencyCode())
            : '...',
    );
    private readonly monthOperationAmounts = computed(() =>
        groupTransactionAmounts(this.selectedMonthTransactions(), operationType, (transaction) =>
            this.convertTransactionAmount(transaction),
        ),
    );
    private readonly analyticsMonthOperationAmounts = computed(() =>
        groupTransactionAmounts(this.analyticsMonthTransactions(), operationType, (transaction) =>
            this.convertAnalyticsTransactionAmount(transaction),
        ),
    );
    readonly debtSummary = computed<DebtSummary>(() => {
        const primaryAccount = this.primaryAccount();
        const primaryBalance = primaryAccount
            ? this.convertAccountAmount(primaryAccount.id, primaryAccount.balanceValue)
            : 0;
        const selectedMonthKey = monthKey(this.selectedMonth());
        const debtTransactions = this.debtTransactionResponses().filter(
            (transaction) => this.transactionMonthKey(transaction.date) <= selectedMonthKey,
        );

        return calculateDebtSummary(debtTransactions, primaryBalance, (transaction) =>
            knownAmount(this.convertTransactionAmount(transaction)),
        );
    });
    readonly incomeVsExpense = computed<ReadonlyArray<AnalyticsStackedPoint>>(() =>
        this.monthsForSelectedYear().map((month) => {
            const amounts = groupTransactionAmounts(
                this.transactionsForMonth(month),
                operationType,
                (transaction) => this.convertAnalyticsTransactionAmount(transaction),
            );

            return {
                label: compactMonthLabel(month),
                income: amounts.get('income')?.total ?? 0,
                expense: amounts.get('expense')?.total ?? 0,
            };
        }),
    );
    readonly transferIncomeChart = computed<ReadonlyArray<AnalyticsSeriesPoint>>(() =>
        this.monthsForSelectedYear().map((month) => {
            const value = this.transactionsForMonth(month)
                .filter((transaction) => transaction.category.type === 'TransferIncome')
                .reduce(
                    (sum, transaction) =>
                        sum +
                        Math.abs(knownAmount(this.convertAnalyticsTransactionAmount(transaction))),
                    0,
                );

            return {
                label: compactMonthLabel(month),
                value,
            };
        }),
    );
    readonly transferAccounts = computed(() =>
        summarizeAccountTransfers(this.selectedYearTransactions(), this.accounts()),
    );
    readonly categoryMonthTable = computed<AnalyticsCategoryMonthTable>(() => {
        const months = this.monthsForSelectedYear();
        const incomeRows = this.buildCategoryMonthRows(months, 'income');
        const expenseRows = this.buildCategoryMonthRows(months, 'expense');
        const debtRows = this.buildDebtMonthRows(months);

        return {
            months: months.map((month) => compactMonthLabel(month)),
            incomeRows,
            expenseRows,
            debtRows,
            incomeSummary: this.buildMonthSummary(months, incomeRows),
            expenseSummary: this.buildMonthSummary(months, expenseRows),
            debtSummary: this.buildMonthSummary(months, debtRows, { totalFromLastCell: true }),
        };
    });
    readonly transferExpenseChart = computed<ReadonlyArray<AnalyticsSeriesPoint>>(() =>
        this.monthsForSelectedYear().map((month) => ({
            label: compactMonthLabel(month),
            value: this.transactionsForMonth(month)
                .filter((transaction) => transaction.category.type === 'TransferExpense')
                .reduce(
                    (sum, transaction) =>
                        sum +
                        Math.abs(knownAmount(this.convertAnalyticsTransactionAmount(transaction))),
                    0,
                ),
        })),
    );
    readonly debtDetailItems = computed<ReadonlyArray<DebtDetailItem>>(() =>
        this.debtTransactionResponses()
            .filter(
                (transaction) =>
                    this.analyticsSelectedAccountId() === 'all' ||
                    transaction.account.id === this.analyticsSelectedAccountId(),
            )
            .flatMap((transaction) => {
                const kind = resolveDebtCategoryKind(transaction.category.name);
                const month = apiDateMonthKey(transaction.date);
                if (!kind || !month) return [];
                const amount = Math.abs(this.convertAnalyticsTransactionAmount(transaction));
                const hasConvertedAmount = Number.isFinite(amount);
                return [
                    {
                        id: transaction.id,
                        date: transaction.date,
                        month,
                        kind,
                        amount: knownAmount(amount),
                        amountLabel: hasConvertedAmount
                            ? formatMoney(amount, this.analyticsCurrencyCode())
                            : formatMoney(
                                  Math.abs(transaction.amount),
                                  transaction.account.currencyCode,
                              ),
                        account:
                            this.accountsById().get(transaction.account.id)?.name ??
                            transaction.account.name,
                        category: transaction.category.name,
                        description: transaction.description ?? '',
                    },
                ];
            }),
    );
    readonly monthlyExpensesChart = computed<ReadonlyArray<AnalyticsSeriesPoint>>(() =>
        this.incomeVsExpense().map((item) => ({ label: item.label, value: item.expense })),
    );
    readonly analyticsDailyExpenses = computed(() => {
        const month = this.selectedMonth();
        return buildAnalyticsDailyExpenses(month, this.transactionsForMonth(month), (transaction) =>
            this.convertAnalyticsTransactionAmount(transaction),
        );
    });
    readonly balanceDynamicsChart = computed<ReadonlyArray<AnalyticsSeriesPoint>>(() =>
        this.monthsForSelectedYear().map((month) => {
            const key = monthKey(month);
            const value = this.yearBalanceResponses()
                .filter((balance) => apiMonthKey(balance.year, balance.month) === key)
                .filter(
                    (balance) =>
                        this.analyticsSelectedAccountId() === 'all' ||
                        balance.accountId === this.analyticsSelectedAccountId(),
                )
                .reduce(
                    (sum, balance) =>
                        sum +
                        this.convertAnalyticsAccountAmount(
                            balance.accountId,
                            balance.closingBalance,
                        ),
                    0,
                );

            return {
                label: compactMonthLabel(month),
                value,
            };
        }),
    );
    readonly yearBalancesReady = computed(
        () => !this.monthsMissingBalances(this.monthsForSelectedYear()).length,
    );
    readonly tagExpensesChart = computed<ReadonlyArray<CategoryBreakdownItem>>(() => {
        const totals = categoryTotals(
            this.analyticsMonthTransactions().filter((transaction) =>
                isExpenseOperationTransaction(transaction),
            ),
            (transaction) => Math.abs(this.convertAnalyticsTransactionAmount(transaction)),
        );
        const tagGroups = this.tagGroups();
        const max = Math.max(
            1,
            ...tagGroups.map((tag) =>
                tag.categories.reduce((sum, category) => sum + (totals.get(category.id) ?? 0), 0),
            ),
        );

        return tagGroups
            .map((tag) => {
                const amountValue = tag.categories.reduce(
                    (sum, category) => sum + (totals.get(category.id) ?? 0),
                    0,
                );

                return {
                    id: tag.id,
                    name: tag.name,
                    amount: formatMoney(amountValue, this.analyticsCurrencyCode()),
                    amountValue,
                    progress: Math.round((amountValue / max) * 100),
                    color: tag.color,
                    type: 'expense' as const,
                    tone: 'warning' as const,
                    isSystem: false,
                };
            })
            .filter((item) => item.amountValue > 0);
    });
    readonly topExpensesChart = computed<ReadonlyArray<CategoryBreakdownItem>>(() =>
        [...this.analyticsExpenseCategories()]
            .sort((a, b) => b.amountValue - a.amountValue)
            .slice(0, 5),
    );
    readonly analyticsMetrics = computed<ReadonlyArray<AnalyticsMetricCard>>(() => {
        const amounts = this.analyticsMonthOperationAmounts();
        const income = amounts.get('income')?.total ?? 0;
        const expense = amounts.get('expense')?.total ?? 0;
        const incomeWithoutRate = formatUnconvertedAmounts(amounts.get('income'));
        const expenseWithoutRate = formatUnconvertedAmounts(amounts.get('expense'));
        const net = income - expense;
        const currencyCode = this.analyticsCurrencyCode();

        return [
            {
                id: 'metric-income',
                label: 'Доходы',
                value: formatMoney(income, currencyCode),
                caption: incomeWithoutRate || 'Поступления за выбранный период',
            },
            {
                id: 'metric-expense',
                label: 'Расходы',
                value: formatMoney(expense, currencyCode),
                caption: expenseWithoutRate || 'Списания за выбранный период',
            },
            {
                id: 'metric-net',
                label: 'Чистый итог',
                value: formatMoney(net, currencyCode),
                caption:
                    incomeWithoutRate || expenseWithoutRate
                        ? 'Неполный итог'
                        : net >= 0
                          ? 'Период закрывается в плюс'
                          : 'Расходы выше доходов',
            },
        ];
    });
    readonly summaryCards = computed<ReadonlyArray<HomeSummaryCard>>(() => {
        const balanceDisplayAccountId = this.selectedBalanceDisplayAccountId();
        const balanceDisplayAccount =
            balanceDisplayAccountId === ALL_ACCOUNTS_BALANCE_ID
                ? undefined
                : this.accounts().find((account) => account.id === balanceDisplayAccountId);
        const balanceSummaryValue = balanceDisplayAccount
            ? this.convertAccountAmount(
                  balanceDisplayAccount.id,
                  balanceDisplayAccount.balanceValue,
              )
            : this.accountSummaryBalance();
        const hasSelectedMonthBalances = this.hasSelectedMonthBalances();
        const balanceValue = hasSelectedMonthBalances
            ? formatMoney(balanceSummaryValue, this.applicationCurrencyCode())
            : '...';
        const debtSummary = this.debtSummary();
        const debtBalanceValue = hasSelectedMonthBalances
            ? formatMoney(debtSummary.balanceAfterClosing, this.applicationCurrencyCode())
            : '...';
        const income = this.monthOperationAmounts().get('income');
        const expense = this.monthOperationAmounts().get('expense');
        const incomeWithoutRate = formatUnconvertedAmounts(income);
        const expenseWithoutRate = formatUnconvertedAmounts(expense);

        return [
            {
                id: 'balance',
                label: 'Баланс',
                value: balanceValue,
                helper: balanceDisplayAccount?.name ?? 'Все счета',
                tone: hasSelectedMonthBalances && balanceSummaryValue < 0 ? 'negative' : 'primary',
                icon: 'account_balance_wallet',
            },
            {
                id: 'debt-balance',
                label: 'После долгов',
                value: debtBalanceValue,
                helper: 'Баланс после закрытия долгов',
                helperLines: hasSelectedMonthBalances
                    ? [
                          `Я должен: ${formatMoney(debtSummary.owedByMe, this.applicationCurrencyCode())}`,
                          `Мне должны: ${formatMoney(debtSummary.owedToMe, this.applicationCurrencyCode())}`,
                      ]
                    : ['Я должен: ...', 'Мне должны: ...'],
                tone: 'neutral',
                icon: 'balance',
            },
            {
                id: 'income',
                label: 'Доходы',
                value: `+${formatMoney(income?.total ?? 0, this.applicationCurrencyCode())}`,
                helper: 'За выбранный месяц',
                helperLines: incomeWithoutRate ? ['Неполный итог', incomeWithoutRate] : undefined,
                tone: 'positive',
                icon: 'south_west',
            },
            {
                id: 'expense',
                label: 'Расходы',
                value: `-${formatMoney(expense?.total ?? 0, this.applicationCurrencyCode())}`,
                helper: 'За выбранный месяц',
                helperLines: expenseWithoutRate ? ['Неполный итог', expenseWithoutRate] : undefined,
                tone: 'negative',
                icon: 'north_east',
            },
        ];
    });
    readonly activeTabTitle = computed(() => {
        switch (this.activeTab()) {
            case 'accounts':
                return 'Счета';
            case 'analytics':
                return 'Аналитика';
            case 'categories':
                return 'Категории';
            case 'settings':
                return 'Настройки';
            default:
                return 'Транзакции';
        }
    });
    readonly activeTabDescription = computed(() => {
        switch (this.activeTab()) {
            case 'accounts':
                return 'Баланс выбранного месяца, счета и переводы между ними.';
            case 'analytics':
                return 'План расходов, графики доходов и расходов и экспорт операций.';
            case 'categories':
                return 'Категории доходов и расходов, их порядок и теги аналитики.';
            case 'settings':
                return 'Основная валюта, стартовые значения и параметры рабочего кабинета.';
            default:
                return 'Плановые операции и журнал транзакций выбранного месяца.';
        }
    });

    constructor() {
        this.destroyRef.onDestroy(() => {
            this.isDestroyed = true;
            this.shouldRefreshTagDetailsAfterLoad = false;
        });
    }

    loadDashboard(showLoader = true): void {
        if (showLoader && this.isLoading()) {
            return;
        }

        if (showLoader) {
            this.isLoading.set(true);
        }

        this.errorMessage.set('');
        this.loadCategoriesForTab(this.activeTab());
        const requestId = ++this.dashboardLoadRequestId;
        const accountEditRevision = this.accountEditRevision();
        const descriptionRevision = this.descriptionRevision;

        const cacheQuery = JSON.stringify([
            this.selectedMonth().getFullYear(),
            this.transactionQuery(),
            this.transactionPageSize(),
        ]);
        const cacheUserId = this.auth.userId();
        const cacheGeneration = privateCacheGeneration();
        const cached = this.cache.read<DashboardPayload>(cacheUserId, cacheQuery);
        if (cached && isDashboardPayload(cached.value) && !this.hasLoaded()) {
            this.setPayload(cached.value);
            this.historyReady.set(true);
            this.cachedDataAt.set(cached.savedAt);
            this.isLoading.set(false);
        }
        this.loadDashboardPayload()
            .pipe(
                finalize(() => {
                    if (requestId === this.dashboardLoadRequestId) {
                        this.isLoading.set(false);
                    }
                }),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: (payload) => {
                    if (requestId !== this.dashboardLoadRequestId) {
                        return;
                    }

                    this.setPayload(payload, false, accountEditRevision, descriptionRevision);
                    this.cachedDataAt.set(null);
                    this.historyReady.set(false);
                    this.areYearTransactionsStale = true;
                    const persist = () => {
                        if (
                            this.summaryReady() &&
                            requestId === this.dashboardLoadRequestId &&
                            this.auth.userId() === cacheUserId &&
                            privateCacheGeneration() === cacheGeneration &&
                            cacheQuery ===
                                JSON.stringify([
                                    this.selectedMonth().getFullYear(),
                                    this.transactionQuery(),
                                    this.transactionPageSize(),
                                ])
                        ) {
                            this.cache.write(cacheUserId, cacheQuery, {
                                ...payload,
                                accounts: this.accountResponses(),
                                yearTransactions: this.yearTransactionResponses(),
                                priorDebtTransactions: this.priorDebtTransactionResponses(),
                                yearBalances: this.yearBalanceResponses(),
                                exchangeRatesByAccountId: this.exchangeRatesByAccountId(),
                                categories: this.categoryResponses(),
                            });
                        }
                    };
                    this.reloadSelectedYearTransactions(persist);
                    this.loadSelectedMonthBalances(persist);
                },
                error: (error) => {
                    if (requestId !== this.dashboardLoadRequestId) {
                        return;
                    }

                    if (!this.cachedDataAt()) {
                        this.clearPayload();
                        this.hasLoaded.set(false);
                    }
                    this.errorMessage.set(toFriendlyApiError(error, FRIENDLY_LOAD_ERROR_MESSAGE));
                },
            });
    }

    setActiveTab(tab: HomeTabId): void {
        if (tab !== 'analytics') this.analyticsView = 'monthly';
        this.activeTab.set(tab);
        this.refreshVisibleTransferBalances();
        if (tab === 'overview' && this.journalNeedsRefresh) this.reloadCurrentTransactionPage();
        this.loadCategoriesForTab(tab);
        this.loadTagDetailsForTab(tab);
        this.loadYearTransactionsForTab(tab);
        this.loadYearBalancesForView();
        this.prefillTransferRateForTab(tab);
    }

    setAnalyticsView(view: AnalyticsViewId): void {
        this.analyticsView = view;
        this.loadYearBalancesForView();
    }

    setSearchQuery(value: string): void {
        const nextQuery = value.trim().slice(0, 100);

        if (nextQuery === this.searchQuery()) {
            return;
        }

        this.searchQuery.set(nextQuery);
        this.reloadCurrentTransactionPage();
    }

    setAccountSearchQuery(value: string): void {
        this.accountSearchQuery.set(value);
    }

    setCategorySearchQuery(value: string): void {
        this.categorySearchQuery.set(value);
    }

    dismissError(): void {
        this.errorMessage.set('');
    }

    setAccountFilter(accountId: string): void {
        if (!this.canUseAccountFilter(accountId)) {
            return;
        }

        if (accountId === this.selectedAccountId()) {
            return;
        }

        this.selectedAccountId.set(accountId);
        this.reloadCurrentTransactionPage();
    }

    setAccountsAccountFilter(accountId: string): void {
        if (!this.canUseAccountFilter(accountId)) {
            return;
        }

        this.accountsSelectedAccountId.set(accountId);
    }

    setAnalyticsAccountFilter(accountId: string): void {
        if (!this.canUseAccountFilter(accountId)) {
            return;
        }

        this.analyticsSelectedAccountId.set(accountId);
    }

    setTransactionPageSize(size: number): void {
        const nextSize = normalizeTransactionPageSize(size);

        if (nextSize === this.transactionPageSize()) {
            return;
        }

        this.transactionPageSize.set(nextSize);
        writeStoredTransactionPageSize(nextSize);

        this.reloadCurrentTransactionPage();
    }

    goToTransactionPage(page: number): void {
        if (!Number.isFinite(page)) {
            return;
        }

        const nextPage = Math.min(
            Math.max(1, Math.trunc(page)),
            this.transactionPagination().totalPages,
        );

        if (nextPage === this.transactionPagination().page) {
            return;
        }

        this.reloadCurrentTransactionPage(nextPage);
    }

    setApplicationCurrencyCode(currencyCode: string): void {
        const nextCode = toSupportedCurrencyCode(currencyCode);

        if (!nextCode || nextCode === this.applicationCurrencyCode() || this.isSaving()) {
            return;
        }

        this.refreshApplicationExchangeRates(nextCode);
    }

    setBalanceDisplayAccount(accountId: string): void {
        const nextAccountId = this.resolveBalanceDisplayAccountId(accountId);

        if (nextAccountId === this.selectedBalanceDisplayAccountId() || this.isSaving()) {
            return;
        }

        this.runMutation(
            this.homeApi.updateBalanceDisplaySettings({
                balanceDisplayAccountId: nextAccountId,
            }),
            'Не удалось сохранить настройку баланса.',
            (currentUser) => {
                this.balanceDisplayAccountId.set(currentUser.balanceDisplayAccountId ?? null);
            },
        );
    }

    goToPreviousMonth(): void {
        this.goToMonth(addMonths(this.selectedMonth(), -1));
    }

    goToNextMonth(): void {
        this.goToMonth(addMonths(this.selectedMonth(), 1));
    }

    startAddingTransaction(): void {
        this.setActiveTab('overview');
        this.editingTransactionId.set(null);
        this.transactionDraft.set(this.getDefaultTransactionDraft());
        this.isTransactionDialogOpen.set(true);
        this.ensureCategoriesLoaded();
    }

    setDefaultTransactionType(type: TransactionType): void {
        if (type !== 'income' && type !== 'expense') return;
        this.defaultTransactionType.set(type);
        writeDefaultTransactionType(this.auth.userId(), type);
    }

    startEditingTransaction(transaction: TransactionItem | string): void {
        const draft =
            typeof transaction === 'string'
                ? this.findTransactionDraft(transaction)
                : this.transactionItemToDraft(transaction);
        const transactionId = typeof transaction === 'string' ? transaction : transaction.id;

        if (!draft) {
            return;
        }

        this.setActiveTab('overview');
        this.editingTransactionId.set(transactionId);
        this.transactionDraft.set(draft);
        this.isTransactionDialogOpen.set(true);
        this.ensureCategoriesLoaded();
    }

    closeTransactionDialog(): void {
        this.isTransactionDialogOpen.set(false);
        this.editingTransactionId.set(null);
    }

    updateTransactionDraft(draft: TransactionDraft): void {
        const validCategories =
            draft.type === 'income' ? this.incomeCategoryOptions() : this.expenseCategoryOptions();
        const nextCategoryId =
            !this.hasLoadedCategories ||
            (validCategories.some((option) => option.value === draft.categoryId) &&
                draft.categoryId)
                ? draft.categoryId
                : (validCategories[0]?.value ?? '');

        this.transactionDraft.set({ ...draft, categoryId: nextCategoryId });
    }

    saveTransaction(): void {
        const draft = this.transactionDraft();
        const editingTransactionId = this.editingTransactionId();

        if (!this.hasLoadedCategories) {
            this.ensureCategoriesLoaded();
        }

        if (!this.canSaveTransactionDraft(draft) || this.isSaving()) {
            return;
        }

        const original = editingTransactionId
            ? this.transactionResponses().find((item) => item.id === editingTransactionId)
            : undefined;
        const dateUnchanged = original && draft.date === this.toDraftDate(original.date);
        const payload = {
            categoryId: draft.categoryId,
            amount: draft.type === 'income' ? Math.abs(draft.amount) : -Math.abs(draft.amount),
            date: dateUnchanged ? original.date : toApiDate(draft.date),
            description: draft.description.trim(),
        };

        if (editingTransactionId) {
            const descriptionOnly =
                original &&
                dateUnchanged &&
                original.amount === payload.amount &&
                original.category.id === payload.categoryId;
            this.runMutation(
                this.homeApi.updateTransaction(editingTransactionId, payload),
                'Не удалось обновить транзакцию.',
                () => {
                    this.isTransactionDialogOpen.set(false);
                    this.editingTransactionId.set(null);
                    this.transactionDraft.set(this.getDefaultTransactionDraft());
                    const revision = ++this.descriptionRevision;
                    this.descriptionEdits.set(editingTransactionId, {
                        description: payload.description,
                        revision,
                    });
                    if (descriptionOnly) {
                        this.applyDescriptionEdit(revision - 1);
                        if (this.searchQuery())
                            this.reloadCurrentTransactionPage(this.transactionPagination().page);
                    } else {
                        this.refreshTransactionData();
                    }
                },
            );
            return;
        }

        this.runMutation(
            this.homeApi.createTransaction({
                accountId: draft.accountId,
                ...payload,
            }),
            'Не удалось добавить транзакцию.',
            () => {
                this.isTransactionDialogOpen.set(false);
                this.editingTransactionId.set(null);
                this.transactionDraft.set(this.getDefaultTransactionDraft());
                this.refreshTransactionData();
            },
        );
    }

    private applyDescriptionEdit(previousRevision: number): void {
        this.transactionResponses.update((items) =>
            this.applyDescriptionEdits(items, previousRevision),
        );
        this.yearTransactionResponses.update((items) =>
            this.applyDescriptionEdits(items, previousRevision),
        );
        this.priorDebtTransactionResponses.update((items) =>
            this.applyDescriptionEdits(items, previousRevision),
        );
    }

    private applyDescriptionEdits(
        items: TransactionResponse[],
        readRevision: number,
    ): TransactionResponse[] {
        if (readRevision === this.descriptionRevision) return items;

        return items.map((item) => {
            const edit = this.descriptionEdits.get(item.id);
            return edit && edit.revision > readRevision
                ? { ...item, description: edit.description }
                : item;
        });
    }

    deleteTransaction(transactionId: string): void {
        const transaction =
            this.transactionResponses().find((item) => item.id === transactionId) ??
            this.yearTransactionResponses().find((item) => item.id === transactionId);

        if (!transaction || this.isTransferTransaction(transaction) || this.isSaving()) {
            return;
        }

        this.runMutation(
            this.homeApi.deleteTransaction(transactionId),
            'Не удалось удалить транзакцию.',
            () => this.refreshTransactionData(),
        );
    }

    updateTransferDraft(draft: TransferDraft): void {
        const previous = this.transferDraft();
        const hasAccountPairChanged =
            previous.fromAccountId !== draft.fromAccountId ||
            previous.toAccountId !== draft.toAccountId;
        const nextDraft = hasAccountPairChanged
            ? { ...draft, rate: null, rateIsInverted: undefined }
            : draft;

        this.transferDraft.set(nextDraft);

        if (hasAccountPairChanged) {
            this.prefillTransferRate(nextDraft);
        }
    }

    updateTransferRate(rate: TransferRateDraft): void {
        ++this.transferRateRequestId;
        this.isTransferRateLoading.set(false);
        this.transferRateError.set('');
        this.transferDraft.update((draft) => ({ ...draft, ...rate }));
    }

    transferBetweenAccounts(): void {
        const draft = this.transferDraft();
        const fromAccount = this.accounts().find((account) => account.id === draft.fromAccountId);
        const toAccount = this.accounts().find((account) => account.id === draft.toAccountId);

        if (
            !isPositiveFiniteAmount(draft.amount) ||
            !fromAccount ||
            !toAccount ||
            draft.fromAccountId === draft.toAccountId ||
            this.isSaving()
        ) {
            return;
        }

        const usesSameCurrency = fromAccount.currencyCode === toAccount.currencyCode;
        if (calculateTransferReceiveAmount(draft.amount, usesSameCurrency ? 1 : (draft.rate ?? 0)) <= 0) {
            return;
        }

        const rate = usesSameCurrency ? null : draft.rate;
        const description = draft.description.trim() || 'Перевод между счетами';

        this.runMutation(
            this.homeApi.createTransfer({
                fromAccountId: draft.fromAccountId,
                toAccountId: draft.toAccountId,
                amount: draft.amount,
                date: this.defaultDateForSelectedMonth(),
                rate,
                description,
            }),
            'Не получилось выполнить перевод. Проверьте счета, сумму и курс.',
            () => {
                this.transferDraft.update((value) => ({
                    ...value,
                    amount: 0,
                    rate: null,
                    rateIsInverted: undefined,
                    description: '',
                }));
                this.refreshTransactionData();
            },
        );
    }

    setNewAccountName(value: string): void {
        this.newAccountName.set(value);
        this.accountNameError.set('');
    }

    setNewAccountCurrency(value: string): void {
        const nextCode = toSupportedCurrencyCode(value);

        if (!nextCode) {
            return;
        }

        this.newAccountCurrency.set(nextCode);
    }

    setNewAccountInitialBalance(value: number): void {
        this.newAccountInitialBalance.set(this.normalizeInitialBalance(value));
    }

    setCategorySortMode(mode: CategorySortMode): void {
        const nextMode = mode === 'alphabetical' ? 'alphabetical' : 'priority';

        this.categorySortMode.set(nextMode);
        writeStoredCategorySortMode(nextMode);
        this.ensureDraftDefaults();
    }

    moveCategory(categoryId: string, direction: CategoryMoveDirection): void {
        if (this.isSaving()) {
            return;
        }

        const previousPriorityIds = this.categoryPriorityIds();
        const nextPriorityIds = moveCategoryPriority(
            this.categoryResponses(),
            previousPriorityIds,
            categoryId,
            direction,
        );

        if (nextPriorityIds.every((id, index) => id === previousPriorityIds[index])) {
            return;
        }

        this.categoryPriorityIds.set(nextPriorityIds);

        if (this.categorySortMode() !== 'priority') {
            this.categorySortMode.set('priority');
            writeStoredCategorySortMode('priority');
        }

        this.ensureDraftDefaults();

        this.runMutation(
            this.homeApi.updateCategoryOrder({ categoryIds: [...nextPriorityIds] }),
            'Не удалось сохранить порядок категорий.',
            () => undefined,
            () => {
                this.categoryPriorityIds.set(previousPriorityIds);
                this.ensureDraftDefaults();
            },
        );
    }

    setAccountSortMode(mode: AccountSortMode): void {
        this.accountSortMode.set(mode);
        writeStoredAccountSortMode(mode);
    }

    reorderAccounts(accountIds: ReadonlyArray<string>): void {
        if (this.isSaving()) return;
        const previousAccounts = this.accountResponses();
        const previousMode = this.accountSortMode();
        const knownIds = new Set(previousAccounts.map((account) => account.id));
        if (
            new Set(accountIds).size !== accountIds.length ||
            accountIds.some((id) => !knownIds.has(id))
        )
            return;
        const positions = new Map(accountIds.map((id, index) => [id, index]));
        this.accountResponses.set(
            previousAccounts.map((account) => ({
                ...account,
                sortOrder: positions.get(account.id) ?? null,
            })),
        );
        this.setAccountSortMode('priority');
        this.runMutation(
            this.homeApi.updateAccountOrder(accountIds),
            'Не удалось сохранить порядок счетов.',
            () => {},
            () => {
                this.accountResponses.set(previousAccounts);
                this.setAccountSortMode(previousMode);
            },
        );
    }

    reorderCategories(categoryIds: ReadonlyArray<string>): void {
        if (this.isSaving()) {
            return;
        }

        const previousPriorityIds = this.categoryPriorityIds();
        const nextPriorityIds = normalizePriorityIds(this.categoryResponses(), categoryIds);

        if (nextPriorityIds.every((id, index) => id === previousPriorityIds[index])) {
            return;
        }

        this.categoryPriorityIds.set(nextPriorityIds);

        if (this.categorySortMode() !== 'priority') {
            this.categorySortMode.set('priority');
            writeStoredCategorySortMode('priority');
        }

        this.ensureDraftDefaults();

        this.runMutation(
            this.homeApi.updateCategoryOrder({ categoryIds: [...nextPriorityIds] }),
            'Не удалось сохранить порядок категорий.',
            () => undefined,
            () => {
                this.categoryPriorityIds.set(previousPriorityIds);
                this.ensureDraftDefaults();
            },
        );
    }

    resetCategoryOrder(): void {
        if (this.isSaving()) {
            return;
        }

        const previousPriorityIds = this.categoryPriorityIds();
        const nextPriorityIds = normalizePriorityIds(this.categoryResponses(), []);

        this.categoryPriorityIds.set(nextPriorityIds);
        this.ensureDraftDefaults();

        this.runMutation(
            this.homeApi.resetCategoryOrder({ categoryIds: [...nextPriorityIds] }),
            'Не удалось сбросить порядок категорий.',
            () => undefined,
            () => {
                this.categoryPriorityIds.set(previousPriorityIds);
                this.ensureDraftDefaults();
            },
        );
    }

    createPrimaryAccount(color?: string): void {
        if (this.isSaving()) {
            return;
        }

        const currencyCode = this.newAccountCurrency();
        const message =
            'Не получилось создать основной счёт. Проверьте валюту и попробуйте ещё раз.';
        this.primaryAccountError.set('');

        this.runMutation(
            this.homeApi.createAccount({
                name: PRIMARY_ACCOUNT_NAME,
                currencyCode,
                color: resolveHexColor(color) ?? ACCOUNT_COLORS[0],
                initialBalance: this.newAccountInitialBalance(),
            }),
            message,
            () => {
                this.newAccountName.set('');
                this.newAccountInitialBalance.set(0);
                this.accountNameError.set('');
                this.dashboardLoadRequestId++;
                this.refreshAccountData({
                    reloadYearTransactions: false,
                    defaultApplicationCurrencyCode: currencyCode,
                });
            },
            (error) => this.primaryAccountError.set(toFriendlyApiError(error, message)),
            { reportGlobally: false },
        );
    }

    createNewAccount(color?: string): void {
        const name = this.newAccountName().trim();

        if (!name || this.isSaving()) {
            return;
        }

        this.accountNameError.set('');

        this.runMutation(
            this.homeApi.createAccount({
                name,
                currencyCode: this.newAccountCurrency(),
                color:
                    resolveHexColor(color) ??
                    nextAccountColor(this.accounts().map((account) => account.color)),
                initialBalance: this.newAccountInitialBalance(),
            }),
            'Не удалось создать счёт.',
            (accountId) => {
                this.lastCreatedAccountId.set(accountId);
                this.newAccountName.set('');
                this.newAccountInitialBalance.set(0);
                this.accountNameError.set('');
                this.refreshAccountData({ reloadYearTransactions: false });
            },
            (error) => {
                this.accountNameError.set(
                    getApiFieldError(error, 'name') ||
                        toFriendlyApiError(error, 'Не удалось создать счёт.'),
                );
            },
            { reportGlobally: false },
        );
    }

    renameAccount(event: { accountId: string; name: string; color?: string | null }): void {
        const name = event.name.trim();
        const account = this.accountsById().get(event.accountId);

        if (!name || !account || this.isSaving()) {
            return;
        }

        const color = resolveHexColor(event.color) ?? account.color;
        const message = 'Не удалось сохранить изменения счёта.';
        this.accountEditError.set('');

        this.runMutation(
            this.homeApi.updateAccount(account.id, {
                name,
                color,
            }),
            message,
            () => {
                const revision = this.accountEditRevision() + 1;
                this.accountEdits.set(account.id, { name, color, revision });
                this.accountResponses.update((accounts) =>
                    accounts.map((item) =>
                        item.id === account.id ? { ...item, name, color } : item,
                    ),
                );
                this.accountEditRevision.set(revision);
            },
            (error) => {
                this.accountEditError.set(
                    getApiFieldError(error, 'name') || toFriendlyApiError(error, message),
                );
            },
            { reportGlobally: false },
        );
    }

    private withCurrentAccountDetails(transaction: TransactionResponse): TransactionResponse {
        const account = this.accountsById().get(transaction.account.id);
        if (
            !account ||
            (account.name === transaction.account.name &&
                account.color === transaction.account.color)
        ) {
            return transaction;
        }
        return {
            ...transaction,
            account: { ...transaction.account, name: account.name, color: account.color },
        };
    }

    private setAccountResponses(accounts: AccountResponse[], readRevision: number): void {
        // A fetch that began before a successful edit can still contain the old name or color.
        this.accountResponses.set(
            accounts.map((account) => {
                const edit = this.accountEdits.get(account.id);
                return edit && edit.revision > readRevision
                    ? { ...account, name: edit.name, color: edit.color }
                    : account;
            }),
        );
    }

    deleteAccount(accountId: string): void {
        const account = this.accountResponses().find((item) => item.id === accountId);

        if (!account || isPrimaryAccountResponse(account) || this.isSaving()) {
            return;
        }

        this.runMutation(
            this.homeApi.deleteAccount(accountId),
            'Не удалось архивировать счёт.',
            () => this.refreshAccountData(),
        );
    }

    loadAccountArchive(): void {
        if (this.accountArchive()?.status === 'loading') return;

        this.accountArchive.set({ status: 'loading' });
        this.loadAllPages((page) => this.homeApi.getAccounts({ page, isArchived: true }))
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (accounts) => {
                    this.accountArchive.set({
                        status: 'ready',
                        accounts: accounts.map((account) => ({
                            id: account.id,
                            name: account.name,
                            balanceLabel: formatMoney(account.currentBalance, account.currencyCode),
                            color: safeHexColor(account.color, ACCOUNT_COLORS[0]),
                        })),
                    });
                },
                error: (error) => {
                    this.accountArchive.set({
                        status: 'error',
                        message: toFriendlyApiError(error, 'Не удалось загрузить архив счетов.'),
                    });
                },
            });
    }

    deleteArchivedAccount(accountId: string): void {
        const archive = this.accountArchive();
        if (archive?.status !== 'ready' || this.isSaving()) return;
        const account = archive.accounts.find((item) => item.id === accountId);
        if (!account || this.accountsById().has(accountId)) return;

        const message = 'Не удалось удалить счёт. Обновите архив и попробуйте ещё раз.';
        this.accountArchive.set({ status: 'ready', accounts: archive.accounts });
        this.runMutation(
            this.homeApi.deleteArchivedAccount(accountId),
            message,
            () => {
                this.accountArchive.set({
                    status: 'ready',
                    accounts: archive.accounts.filter((item) => item.id !== accountId),
                    deletedName: account.name,
                });
                const keep = (items: TransactionResponse[]) =>
                    items.filter((item) => item.account.id !== accountId);
                this.transactionResponses.update(keep);
                this.yearTransactionResponses.update(keep);
                this.priorDebtTransactionResponses.update(keep);
                this.refreshAccountData();
            },
            (error) => this.accountArchive.set({
                status: 'ready',
                accounts: archive.accounts,
                deleteError: toFriendlyApiError(error, message),
            }),
            { reportGlobally: false },
        );
    }

    restoreAccount(accountId: string): void {
        const archive = this.accountArchive();
        if (archive?.status !== 'ready' || this.isSaving()) return;
        const account = archive.accounts.find((item) => item.id === accountId);
        if (!account) return;

        const message = 'Не удалось восстановить счёт.';
        this.accountArchive.set({ status: 'ready', accounts: archive.accounts });
        this.runMutation(
            this.homeApi.restoreAccount(accountId),
            message,
            () => {
                this.accountArchive.set({
                    status: 'ready',
                    accounts: archive.accounts.filter((item) => item.id !== accountId),
                    restoredName: account.name,
                });
                this.refreshAccountData();
            },
            (error) => {
                this.accountArchive.set({
                    status: 'ready',
                    accounts: archive.accounts,
                    restoreError:
                        readApiError(error)?.code === 'Account.NameAlreadyExists'
                            ? `Сначала переименуйте активный счёт «${account.name}».`
                            : toFriendlyApiError(error, message),
                });
            },
            { reportGlobally: false },
        );
    }

    setNewIncomeCategory(value: string): void {
        this.newIncomeCategory.set(value);
    }

    setNewExpenseCategory(value: string): void {
        this.newExpenseCategory.set(value);
    }

    setNewIncomeCategoryColor(value: string): void {
        const nextColor = resolveHexColor(value);

        if (!nextColor) {
            return;
        }

        this.newIncomeCategoryColor.set(nextColor);
    }

    setNewExpenseCategoryColor(value: string): void {
        const nextColor = resolveHexColor(value);

        if (!nextColor) {
            return;
        }

        this.newExpenseCategoryColor.set(nextColor);
    }

    setNewTagGroup(value: string): void {
        this.newTagGroup.set(value);
    }

    setNewTagGroupColor(value: string): void {
        const nextColor = resolveHexColor(value);

        if (!nextColor) {
            return;
        }

        this.newTagGroupColor.set(nextColor);
    }

    addIncomeCategory(): void {
        this.createCategory(this.newIncomeCategory(), 'Credit', this.newIncomeCategoryColor());
    }

    addExpenseCategory(): void {
        this.createCategory(this.newExpenseCategory(), 'Debit', this.newExpenseCategoryColor());
    }

    updateCategory(edit: CategoryEdit): void {
        const category = this.categoryResponses().find((item) => item.id === edit.id);
        const name = edit.name.trim();
        const color = resolveHexColor(edit.color);
        if (
            !category ||
            category.isSystem ||
            isDebtCategoryName(category.name) ||
            !name ||
            !color ||
            this.isSaving()
        ) return;
        if (isDebtCategoryName(name)) {
            this.categorySaveError.set('Это название зарезервировано для долгов.');
            return;
        }

        const changes = { name, color, type: category.type };
        this.saveCategory(
            this.homeApi.updateCategory(category.id, changes),
            'Не удалось изменить категорию.',
            () => {
                const updated = { ...category, ...changes };
                this.categoryResponses.update((items) =>
                    items.map((item) => (item.id === updated.id ? updated : item)),
                );
                const sync = (items: TransactionResponse[]) =>
                    items.map((item) =>
                        item.category.id === updated.id ? { ...item, category: updated } : item,
                    );
                this.transactionResponses.update(sync);
                this.yearTransactionResponses.update(sync);
                this.refreshLoadedTagDetails();
            },
        );
    }

    deleteCategory(categoryId: string): void {
        const category = this.categoryResponses().find((item) => item.id === categoryId);

        if (!category || category.isSystem || isDebtCategoryName(category.name) || this.isSaving()) {
            return;
        }

        this.saveCategory(
            this.homeApi.deleteCategory(categoryId),
            'Не удалось удалить категорию.',
            () => {
                this.reloadCategories();
                this.refreshLoadedTagDetails();
            },
        );
    }

    addTagGroup(): void {
        const name = this.newTagGroup().trim();

        if (!name || this.isSaving()) {
            return;
        }

        const message = 'Не удалось создать тег.';
        this.tagCreateError.set('');
        this.runMutation(
            this.homeApi.createTag({
                name,
                color: this.newTagGroupColor(),
            }),
            message,
            () => {
                this.newTagGroup.set('');
                this.tagCreateRevision.update((revision) => revision + 1);
                this.reloadTags();
            },
            (error) =>
                this.tagCreateError.set(
                    getApiFieldError(error, 'name') || toFriendlyApiError(error, message),
                ),
            { reportGlobally: false },
        );
    }

    deleteTag(tagId: string): void {
        const tag = this.tagDetailsResponses().find((item) => item.id === tagId && !item.isDeleted);

        if (!tag || this.isSaving()) {
            return;
        }

        this.runMutation(this.homeApi.deleteTag(tagId), 'Не удалось удалить тег.', () =>
            this.reloadTags(),
        );
    }

    assignCategoryToTag(tagId: string, categoryId: string): void {
        const tag = this.tagGroups().find((item) => item.id === tagId);

        if (
            !tag ||
            !this.isAssignableTagCategory(categoryId) ||
            tag.categories.some((category) => category.id === categoryId)
        ) {
            return;
        }

        const categoryIds = new Set(tag.categories.map((category) => category.id));
        categoryIds.add(categoryId);

        this.assignTagCategories(tagId, [...categoryIds]);
    }

    removeCategoryFromTag(tagId: string, categoryId: string): void {
        const tag = this.tagGroups().find((item) => item.id === tagId);

        if (!tag || !tag.categories.some((category) => category.id === categoryId)) {
            return;
        }

        const categoryIds = (tag?.categories ?? [])
            .map((category) => category.id)
            .filter((id) => id !== categoryId);

        this.assignTagCategories(tagId, categoryIds);
    }

    private loadDashboardPayload() {
        return forkJoin({
            accounts: this.loadAccounts(),
            currentUser: this.homeApi.getCurrentUser(),
        }).pipe(
            switchMap(({ accounts, currentUser }) => {
                const applicationCurrencyCode = this.resolvePayloadApplicationCurrencyCode(
                    currentUser,
                    accounts,
                );

                if (!accounts.length) {
                    return of<DashboardPayload>({
                        accounts,
                        currentUser: {
                            ...currentUser,
                            applicationCurrencyCode,
                        },
                        transactionPage: createEmptyTransactionPage(this.transactionPageSize()),
                        yearTransactions: [],
                        priorDebtTransactions: [],
                        yearBalances: [],
                        exchangeRatesByAccountId: new Map<string, number>(),
                    });
                }

                return forkJoin({
                    exchangeRatesByAccountId: of(new Map<string, number>()),
                    transactions: this.loadTransactionPage(
                        this.transactionQuery(),
                        this.transactionPageSize(),
                    ),
                    transactionHistory: of<TransactionHistoryPayload>({
                        yearTransactions: [],
                        priorDebtTransactions: [],
                    }),
                    yearBalances: of<MonthBalanceResponse[]>([]),
                }).pipe(
                    map(
                        ({
                            exchangeRatesByAccountId,
                            transactions,
                            transactionHistory,
                            yearBalances,
                        }): DashboardPayload => ({
                            accounts,
                            currentUser: {
                                ...currentUser,
                                applicationCurrencyCode,
                            },
                            transactionPage: transactions,
                            ...transactionHistory,
                            yearBalances,
                            exchangeRatesByAccountId,
                        }),
                    ),
                );
            }),
        );
    }

    private loadAccounts() {
        const version = ++this.balanceReadVersion;
        this.balanceReadPending = true;
        return this.loadAllPages<AccountResponse>((page) => this.homeApi.getAccounts({ page })).pipe(
            tap(accounts => {
                if (version === this.balanceReadVersion) {
                    this.transferBalances.set(new Map(accounts.map(a => [a.id, a.currentBalance])));
                }
            }),
            finalize(() => {
                if (version === this.balanceReadVersion) this.balanceReadPending = false;
            }),
        );
    }

    private loadCategories(forceReload = false): Observable<CategoryResponse[]> {
        if (this.categoryListRequest && !forceReload) {
            return this.categoryListRequest;
        }

        // Category UI and debt history need the same list during initial loading.
        const request = this.loadAllPages<CategoryResponse>((page) =>
            this.homeApi.getCategories({ page }),
        ).pipe(
            finalize(() => {
                if (this.categoryListRequest === request) {
                    this.categoryListRequest = null;
                }
            }),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        this.categoryListRequest = request;

        return request;
    }

    private loadCategoryData() {
        return forkJoin({
            categories: this.loadCategories(true),
            order: this.homeApi.getCategoryOrder(),
        });
    }

    private loadTagDetails() {
        return this.loadAllPages<TagResponse>((page) => this.homeApi.getTags({ page })).pipe(
            switchMap((tags) => {
                if (!tags.length) {
                    return of<TagDetailsResponse[]>([]);
                }

                return from(tags).pipe(
                    mergeMap(
                        (tag, index) =>
                            this.toTagDetails(tag).pipe(map((details) => ({ index, details }))),
                        4,
                    ),
                    toArray(),
                    map((results) =>
                        results.sort((a, b) => a.index - b.index).map(({ details }) => details),
                    ),
                );
            }),
        );
    }

    private loadTransactions(query: {
        accountId?: string;
        categoryId?: string;
        fromDate?: string;
        toDate: string;
        search?: string;
    }) {
        return this.loadAllPages<TransactionResponse>((page) =>
            this.homeApi.getTransactions({ ...query, page }),
        );
    }

    private loadTransactionHistory(): Observable<TransactionHistoryPayload> {
        const query = this.yearTransactionQuery();
        const yearStartKey = monthKey(startOfYear(this.selectedMonth()));
        const categories = this.hasLoadedCategories
            ? of(this.categoryResponses())
            : this.loadCategories();

        return forkJoin({
            yearTransactions: this.loadTransactions(query),
            priorDebtTransactions: categories.pipe(
                switchMap((items) => {
                    const debtCategories = items.filter((item) => isDebtCategoryName(item.name));

                    if (!debtCategories.length) {
                        return of<TransactionResponse[]>([]);
                    }

                    // Fetch only debt categories before the year, keeping ordinary analytics
                    // within the selected year and retaining existing server-side pagination.
                    return from(debtCategories).pipe(
                        concatMap((category) =>
                            this.loadTransactions({
                                categoryId: category.id,
                                toDate: query.fromDate,
                            }),
                        ),
                        reduce(
                            (transactions, page) => [...transactions, ...page],
                            [] as TransactionResponse[],
                        ),
                        map((transactions) =>
                            transactions.filter(
                                (transaction) =>
                                    isDebtCategoryName(transaction.category.name) &&
                                    this.transactionMonthKey(transaction.date) < yearStartKey,
                            ),
                        ),
                    );
                }),
            ),
        });
    }

    private loadTransactionPage(
        query: { accountId?: string; fromDate: string; toDate: string; search?: string },
        size: number,
        page = 1,
    ): Observable<PagedResponse<TransactionResponse>> {
        return this.homeApi.getTransactions({ ...query, page, size });
    }

    private loadAllPages<T>(
        loadPage: (page: number) => Observable<PagedResponse<T>>,
    ): Observable<T[]> {
        return loadAllPages(loadPage);
    }

    private toTagDetails(tag: TagResponse) {
        return this.homeApi.getTagById(tag.id);
    }

    private loadMonthBalances(accounts: AccountResponse[], months: Date[]) {
        return this.dataLoader.monthBalances(accounts, months);
    }

    private setPayload(
        payload: DashboardPayload,
        ready = true,
        accountEditRevision = this.accountEditRevision(),
        descriptionRevision = this.descriptionRevision,
    ): void {
        this.balancesReady.set(ready);
        this.ratesReady.set(ready);
        if (payload.categories?.length && !this.hasLoadedCategories)
            this.categoryResponses.set(payload.categories);
        this.setAccountResponses(payload.accounts, accountEditRevision);
        this.balanceDisplayAccountId.set(payload.currentUser.balanceDisplayAccountId ?? null);
        this.setApplicationCurrency(payload.currentUser.applicationCurrencyCode);
        this.exchangeRatesByAccountId.set(payload.exchangeRatesByAccountId);
        this.setTransactionPage(payload.transactionPage, undefined, descriptionRevision);
        this.yearTransactionResponses.set(
            this.applyDescriptionEdits(payload.yearTransactions, descriptionRevision),
        );
        this.priorDebtTransactionResponses.set(
            this.applyDescriptionEdits(payload.priorDebtTransactions, descriptionRevision),
        );
        this.areYearTransactionsStale = false;
        this.invalidateBalanceRequests();
        this.yearBalanceResponses.set(payload.yearBalances);
        this.hasLoaded.set(true);
        this.ensureSelectedAccountExists();
        this.ensureDraftDefaults();
        this.loadYearBalancesForView();
    }

    private clearPayload(): void {
        ++this.balanceReadVersion;
        this.balanceReadPending = false;
        this.transferBalances.set(undefined);
        this.accountResponses.set([]);
        this.categoryResponses.set([]);
        this.categoryPriorityIds.set([]);
        this.tagDetailsResponses.set([]);
        this.selectedAccountId.set('all');
        this.accountsSelectedAccountId.set('all');
        this.analyticsSelectedAccountId.set('all');
        this.hasLoadedCategories = false;
        this.isCategoryDataLoading = false;
        this.hasLoadedTagDetails.set(false);
        this.isYearTransactionsLoading.set(false);
        this.areYearTransactionsStale = false;
        this.setTransactionPage(createEmptyTransactionPage(this.transactionPageSize()), null);
        this.yearTransactionResponses.set([]);
        this.priorDebtTransactionResponses.set([]);
        this.invalidateBalanceRequests();
        this.yearBalanceResponses.set([]);
        this.exchangeRatesByAccountId.set(new Map<string, number>());
    }

    private setTransactionPage(
        page: PagedResponse<TransactionResponse>,
        pageMonthKey: string | null = monthKey(this.selectedMonth()),
        descriptionRevision = this.descriptionRevision,
    ): void {
        this.transactionResponses.set(this.applyDescriptionEdits(page.items, descriptionRevision));
        this.transactionPagination.set(mapTransactionPagination(page));
        this.transactionPageMonthKey.set(pageMonthKey);
    }

    private setCategoryResponses(
        categories: ReadonlyArray<CategoryResponse>,
        priorityIds: ReadonlyArray<string> = this.categoryPriorityIds(),
    ): void {
        const nextCategories = [...categories];
        const nextPriorityIds = normalizePriorityIds(nextCategories, priorityIds);

        this.categoryResponses.set(nextCategories);
        this.categoryPriorityIds.set(nextPriorityIds);
    }

    private normalizeInitialBalance(value: number): number {
        if (!Number.isFinite(value) || value <= 0) {
            return 0;
        }

        return Math.round(value * 100) / 100;
    }

    private createCategory(nameValue: string, type: CategoryType, color: string): void {
        const name = nameValue.trim();

        if (!name || this.isSaving()) {
            return;
        }

        this.saveCategory(
            this.homeApi.createCategory({ name, type, color }),
            'Не удалось создать категорию.',
            () => {
                if (type === 'Credit') {
                    this.newIncomeCategory.set('');
                } else {
                    this.newExpenseCategory.set('');
                }
                this.reloadCategories();
            },
        );
    }

    private saveCategory(request: Observable<string>, message: string, onSuccess: () => void): void {
        this.categorySaveError.set('');
        this.runMutation(
            request,
            message,
            () => {
                onSuccess();
                this.categorySaveRevision.update((revision) => revision + 1);
            },
            (error) =>
                this.categorySaveError.set(
                    getApiFieldError(error, 'name') || toFriendlyApiError(error, message),
                ),
            { reportGlobally: false },
        );
    }

    private goToMonth(nextMonth: Date): void {
        const currentYear = this.selectedMonth().getFullYear();
        const nextYear = nextMonth.getFullYear();

        this.selectedMonth.set(nextMonth);

        if (!this.hasLoaded()) {
            this.loadDashboard();
            return;
        }

        if (currentYear === nextYear) {
            this.refreshJournalWhenVisible();
            this.loadSelectedMonthBalances();
            return;
        }

        this.refreshPeriodData();
    }

    private refreshJournalWhenVisible(): void {
        if (this.activeTab() === 'overview') {
            this.reloadCurrentTransactionPage();
            return;
        }
        this.journalNeedsRefresh = true;
        this.currentTransactionPageRequestId++;
    }

    private reloadCurrentTransactionPage(page = 1): void {
        this.journalNeedsRefresh = false;
        this.errorMessage.set('');
        const requestId = ++this.currentTransactionPageRequestId;
        const pageMonthKey = monthKey(this.selectedMonth());
        const descriptionRevision = this.descriptionRevision;

        if (!this.accountResponses().length) {
            this.setTransactionPage(
                createEmptyTransactionPage(this.transactionPageSize()),
                pageMonthKey,
            );
            return;
        }

        this.loadTransactionPage(this.transactionQuery(), this.transactionPageSize(), page)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (transactionPage) => {
                    if (requestId !== this.currentTransactionPageRequestId) {
                        return;
                    }

                    const pagination = mapTransactionPagination(transactionPage);
                    if (this.searchQuery() && page > pagination.totalPages) {
                        this.reloadCurrentTransactionPage(pagination.totalPages);
                        return;
                    }
                    this.setTransactionPage(transactionPage, pageMonthKey, descriptionRevision);
                },
                error: (error) => {
                    if (requestId !== this.currentTransactionPageRequestId) {
                        return;
                    }

                    this.journalNeedsRefresh = true;
                    this.errorMessage.set(
                        toFriendlyApiError(
                            error,
                            'Не удалось обновить список транзакций. Проверьте подключение и попробуйте ещё раз.',
                        ),
                    );
                },
            });
    }

    private reloadSelectedYearTransactions(onLoaded?: () => void): void {
        this.errorMessage.set('');
        const requestId = ++this.selectedYearTransactionsRequestId;
        const descriptionRevision = this.descriptionRevision;

        if (!this.accountResponses().length) {
            this.yearTransactionResponses.set([]);
            this.priorDebtTransactionResponses.set([]);
            this.areYearTransactionsStale = false;
            this.historyReady.set(true);
            this.refreshHistoryExchangeRates(onLoaded);
            return;
        }

        this.isYearTransactionsLoading.set(true);
        this.historyReady.set(false);

        this.loadTransactionHistory()
            .pipe(
                finalize(() => {
                    if (requestId === this.selectedYearTransactionsRequestId) {
                        this.isYearTransactionsLoading.set(false);
                    }
                }),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: ({ yearTransactions, priorDebtTransactions }) => {
                    if (requestId !== this.selectedYearTransactionsRequestId) {
                        return;
                    }

                    this.yearTransactionResponses.set(
                        this.applyDescriptionEdits(yearTransactions, descriptionRevision),
                    );
                    this.priorDebtTransactionResponses.set(
                        this.applyDescriptionEdits(priorDebtTransactions, descriptionRevision),
                    );
                    this.areYearTransactionsStale = false;
                    this.historyReady.set(true);
                    this.refreshHistoryExchangeRates(onLoaded);
                },
                error: (error) => {
                    if (requestId !== this.selectedYearTransactionsRequestId) {
                        return;
                    }

                    this.errorMessage.set(toFriendlyApiError(error, FRIENDLY_LOAD_ERROR_MESSAGE));
                },
            });
    }

    private reloadCategories(): void {
        this.errorMessage.set('');
        const requestId = ++this.categoryReloadRequestId;
        this.isCategoryDataLoading = true;

        this.loadCategoryData()
            .pipe(
                finalize(() => {
                    if (requestId === this.categoryReloadRequestId) {
                        this.isCategoryDataLoading = false;
                    }
                }),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: ({ categories, order }) => {
                    if (requestId !== this.categoryReloadRequestId) {
                        return;
                    }

                    this.setCategoryResponses(categories, order.categoryIds);
                    this.hasLoadedCategories = true;
                    this.ensureDraftDefaults();
                },
                error: (error) => {
                    if (requestId !== this.categoryReloadRequestId) {
                        return;
                    }

                    this.errorMessage.set(
                        toFriendlyApiError(
                            error,
                            'Не удалось обновить категории. Проверьте подключение и попробуйте ещё раз.',
                        ),
                    );
                },
            });
    }

    private loadCategoriesForTab(tab: HomeTabId): void {
        if (tab !== 'overview' && tab !== 'analytics' && tab !== 'categories') {
            return;
        }

        this.ensureCategoriesLoaded();
    }

    private ensureCategoriesLoaded(): void {
        if (this.hasLoadedCategories || this.isCategoryDataLoading || this.isDestroyed) {
            return;
        }

        this.reloadCategories();
    }

    private refreshTransactionData(): void {
        ++this.balanceReadVersion;
        this.balanceReadPending = false;
        this.transferBalances.set(null);
        this.refreshVisibleTransferBalances();
        this.reloadCurrentTransactionPage();
        this.reloadSelectedYearTransactions();
        this.invalidateBalanceRequests();
        this.yearBalanceResponses.set([]);
        this.loadSelectedMonthBalances();
    }

    private refreshVisibleTransferBalances(): void {
        if (this.activeTab() !== 'accounts' || this.transferBalances() !== null || this.balanceReadPending) return;
        const accounts = this.loadAccounts();
        const version = this.balanceReadVersion;
        accounts.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            error: error => {
                if (version === this.balanceReadVersion) {
                    this.errorMessage.set(toFriendlyApiError(error, 'Не удалось обновить остатки счетов.'));
                }
            },
        });
    }

    private refreshPeriodData(): void {
        this.invalidateBalanceRequests();
        this.yearBalanceResponses.set([]);
        if (!this.accountResponses().length) {
            this.setTransactionPage(createEmptyTransactionPage(this.transactionPageSize()));
            this.yearTransactionResponses.set([]);
            this.priorDebtTransactionResponses.set([]);
            return;
        }

        this.refreshJournalWhenVisible();
        this.reloadSelectedYearTransactions();
        this.loadSelectedMonthBalances();
    }

    private loadYearTransactionsForTab(tab: HomeTabId): void {
        if (
            tab !== 'analytics' ||
            !this.areYearTransactionsStale ||
            this.isYearTransactionsLoading()
        ) {
            return;
        }

        this.reloadSelectedYearTransactions();
    }

    private refreshHistoryExchangeRates(onLoaded?: () => void): void {
        const currency = this.applicationCurrencyCode();
        const rates = this.exchangeRatesByAccountId();
        const hasNewHistoricalAccount = this.historyRateAccounts().some(
            (account) => account.currencyCode !== currency && !rates.has(account.id),
        );
        if (!this.ratesReady() || hasNewHistoricalAccount) {
            this.refreshApplicationExchangeRates(
                this.pendingApplicationCurrencyCode ?? currency,
                onLoaded,
            );
        } else {
            onLoaded?.();
        }
    }

    private refreshApplicationExchangeRates(
        applicationCurrencyCode: string,
        onLoaded?: () => void,
    ): void {
        this.errorMessage.set('');
        this.ratesReady.set(false);
        this.pendingApplicationCurrencyCode = applicationCurrencyCode;
        const requestId = ++this.applicationExchangeRatesRequestId;

        this.dataLoader
            .exchangeRates(
                this.accountResponses(),
                applicationCurrencyCode,
                this.historyRateAccounts(),
            )
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (exchangeRatesByAccountId) => {
                    if (requestId !== this.applicationExchangeRatesRequestId) {
                        return;
                    }

                    this.setApplicationCurrency(applicationCurrencyCode);
                    this.pendingApplicationCurrencyCode = null;
                    this.exchangeRatesByAccountId.set(exchangeRatesByAccountId);
                    this.ratesReady.set(true);
                    onLoaded?.();
                },
                error: (error) => {
                    if (requestId !== this.applicationExchangeRatesRequestId) {
                        return;
                    }

                    this.pendingApplicationCurrencyCode = null;
                    this.errorMessage.set(toFriendlyApiError(error, FRIENDLY_LOAD_ERROR_MESSAGE));
                },
            });
    }

    private refreshAccountData(
        options: {
            reloadYearTransactions?: boolean;
            defaultApplicationCurrencyCode?: string;
        } = {},
    ): void {
        this.errorMessage.set('');
        const requestId = ++this.accountDataRequestId;
        const accountEditRevision = this.accountEditRevision();
        const descriptionRevision = this.descriptionRevision;
        const reloadYearTransactions = options.reloadYearTransactions ?? true;
        const defaultApplicationCurrencyCode = options.defaultApplicationCurrencyCode
            ? toSupportedCurrencyCode(options.defaultApplicationCurrencyCode)
            : null;

        this.loadAccounts()
            .pipe(
                switchMap((accounts) => {
                    const selectedAccountId = this.selectedAccountIdForAccounts(accounts);
                    const accountsSelectedAccountId = this.accountFilterIdForAccounts(
                        this.accountsSelectedAccountId(),
                        accounts,
                    );
                    const analyticsSelectedAccountId = this.accountFilterIdForAccounts(
                        this.analyticsSelectedAccountId(),
                        accounts,
                    );
                    if (!accounts.length) {
                        return of({
                            accounts,
                            selectedAccountId,
                            accountsSelectedAccountId,
                            analyticsSelectedAccountId,
                            transactionPage: createEmptyTransactionPage(this.transactionPageSize()),
                            yearTransactions: [],
                            priorDebtTransactions: [],
                            yearBalances: [],
                        });
                    }

                    const balanceMonths = [this.selectedMonth()];

                    return forkJoin({
                        transactions: this.loadTransactionPage(
                            this.transactionQuery(selectedAccountId),
                            this.transactionPageSize(),
                        ),
                        transactionHistory: reloadYearTransactions
                            ? this.loadTransactionHistory()
                            : of<TransactionHistoryPayload>({
                                  yearTransactions: this.yearTransactionResponses(),
                                  priorDebtTransactions: this.priorDebtTransactionResponses(),
                              }),
                        yearBalances: this.loadMonthBalances(accounts, balanceMonths),
                    }).pipe(
                        map(({ transactions, transactionHistory, yearBalances }) => ({
                            accounts,
                            selectedAccountId,
                            accountsSelectedAccountId,
                            analyticsSelectedAccountId,
                            transactionPage: transactions,
                            ...transactionHistory,
                            yearBalances,
                        })),
                    );
                }),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: ({
                    accounts,
                    selectedAccountId,
                    accountsSelectedAccountId,
                    analyticsSelectedAccountId,
                    transactionPage,
                    yearTransactions,
                    priorDebtTransactions,
                    yearBalances,
                }) => {
                    if (requestId !== this.accountDataRequestId) {
                        return;
                    }

                    this.setAccountResponses(accounts, accountEditRevision);
                    this.selectedAccountId.set(selectedAccountId);
                    this.accountsSelectedAccountId.set(accountsSelectedAccountId);
                    this.analyticsSelectedAccountId.set(analyticsSelectedAccountId);
                    this.setTransactionPage(transactionPage, undefined, descriptionRevision);
                    this.yearTransactionResponses.set(
                        this.applyDescriptionEdits(yearTransactions, descriptionRevision),
                    );
                    this.priorDebtTransactionResponses.set(
                        this.applyDescriptionEdits(priorDebtTransactions, descriptionRevision),
                    );
                    this.areYearTransactionsStale = accounts.length > 0 && !reloadYearTransactions;
                    this.invalidateBalanceRequests();
                    this.yearBalanceResponses.set(yearBalances);
                    this.balancesReady.set(true);
                    if (reloadYearTransactions) this.historyReady.set(true);
                    this.refreshApplicationExchangeRates(
                        defaultApplicationCurrencyCode ??
                            this.resolveApplicationCurrencyCode(
                                this.pendingApplicationCurrencyCode ??
                                    this.applicationCurrencyCode(),
                                accounts,
                            ),
                    );
                    this.hasLoaded.set(true);
                    this.ensureDraftDefaults();
                    this.loadSelectedMonthBalances();
                },
                error: (error) => {
                    if (requestId !== this.accountDataRequestId) {
                        return;
                    }

                    this.errorMessage.set(toFriendlyApiError(error, FRIENDLY_LOAD_ERROR_MESSAGE));
                },
            });
    }

    private loadSelectedMonthBalances(onLoaded?: () => void): void {
        const requestId = ++this.selectedMonthBalanceRequestId;
        const missingMonths = this.monthsMissingBalances([this.selectedMonth()]);

        if (!missingMonths.length) {
            this.balancesReady.set(true);
            onLoaded?.();
            this.loadYearBalancesForView();
            return;
        }

        this.balancesReady.set(false);
        this.loadMissingBalances(missingMonths).subscribe({
            next: () => {
                if (requestId !== this.selectedMonthBalanceRequestId) {
                    return;
                }

                this.balancesReady.set(true);
                onLoaded?.();
                this.loadYearBalancesForView();
            },
            error: (error) => {
                if (requestId !== this.selectedMonthBalanceRequestId) {
                    return;
                }

                this.errorMessage.set(
                    toFriendlyApiError(
                        error,
                        'Не удалось обновить балансы счетов. Проверьте подключение и попробуйте ещё раз.',
                    ),
                );
            },
        });
    }

    private loadYearBalancesForView(): void {
        if (
            this.activeTab() !== 'analytics' ||
            this.analyticsView !== 'yearly' ||
            !this.balancesReady()
        ) {
            return;
        }

        this.loadYearBalancesForSelectedYear();
    }

    private prefillTransferRateForTab(tab: HomeTabId): void {
        if (tab !== 'accounts') {
            return;
        }

        const draft = this.transferDraft();

        if (!this.shouldPrefillTransferRate(draft)) {
            return;
        }

        this.prefillTransferRate(draft);
    }

    private loadYearBalancesForSelectedYear(): void {
        const selectedYear = this.selectedMonth().getFullYear();

        if (this.loadingYearBalanceYear === selectedYear) {
            return;
        }

        const missingMonths = this.monthsMissingBalances(this.monthsForSelectedYear());

        if (!missingMonths.length) {
            return;
        }

        const requestId = ++this.yearBalanceRequestId;
        this.loadingYearBalanceYear = selectedYear;

        this.loadMissingBalances(missingMonths)
            .pipe(
                finalize(() => {
                    if (requestId === this.yearBalanceRequestId) {
                        this.loadingYearBalanceYear = null;
                    }
                }),
            )
            .subscribe({
                error: (error) => {
                    if (requestId !== this.yearBalanceRequestId) {
                        return;
                    }

                    this.errorMessage.set(
                        toFriendlyApiError(
                            error,
                            'Не удалось загрузить годовую динамику балансов. Проверьте подключение и попробуйте ещё раз.',
                        ),
                    );
                },
            });
    }

    private loadMissingBalances(months: Date[]) {
        return this.dataLoader
            .monthBalances(this.accountResponses(), months, (id, year, month) =>
                this.loadSharedMonthBalance(id, year, month),
            )
            .pipe(takeUntil(this.resetBalanceRequests), takeUntilDestroyed(this.destroyRef));
    }

    private loadSharedMonthBalance(
        id: string,
        year: number,
        month: number,
    ): Observable<MonthBalanceResponse> {
        const existing = this.yearBalanceResponses().find(
            (item) => item.accountId === id && item.year === year && item.month === month,
        );
        if (existing) return of(existing);

        const key = getMonthBalanceCacheKey(id, year, month);
        const pending = this.balanceRequests.get(key);
        if (pending) return pending;

        const request = this.homeApi.getMonthBalance(id, year, month).pipe(
            tap((balance) => this.mergeMonthBalances([balance])),
            finalize(() => {
                if (this.balanceRequests.get(key) === request) this.balanceRequests.delete(key);
            }),
            shareReplay({ bufferSize: 1, refCount: true }),
        );
        this.balanceRequests.set(key, request);
        return request;
    }

    private invalidateBalanceRequests(): void {
        this.selectedMonthBalanceRequestId++;
        this.yearBalanceRequestId++;
        this.loadingYearBalanceYear = null;
        this.balanceRequests.clear();
        this.resetBalanceRequests.next();
    }

    private monthsMissingBalances(months: ReadonlyArray<Date>): Date[] {
        return findMissingBalanceMonths(
            this.accountResponses(),
            this.yearBalanceResponses(),
            months,
        );
    }

    private mergeMonthBalances(balances: ReadonlyArray<MonthBalanceResponse>): void {
        if (!balances.length) {
            return;
        }

        this.yearBalanceResponses.set(
            mergeMonthBalanceCache(this.yearBalanceResponses(), balances),
        );
    }

    private assignTagCategories(tagId: string, categoryIds: string[]): void {
        if (this.isSaving()) {
            return;
        }

        this.runMutation(
            this.homeApi.assignTagCategories(tagId, { categoryIds }),
            'Не удалось обновить категории тега.',
            () => {
                this.applyTagCategoryAssignment(tagId, categoryIds);
                this.reloadTags();
            },
        );
    }

    private loadTagDetailsForTab(tab: HomeTabId): void {
        if (tab !== 'analytics' && tab !== 'categories') {
            return;
        }

        if (this.hasLoadedTagDetails() || this.isTagDetailsLoading) {
            return;
        }

        this.reloadTags();
    }

    private refreshLoadedTagDetails(): void {
        if (!this.hasLoadedTagDetails() && !this.isTagDetailsLoading) {
            return;
        }

        this.reloadTags();
    }

    private reloadTags(): void {
        if (this.isDestroyed) {
            return;
        }

        if (this.isTagDetailsLoading) {
            this.shouldRefreshTagDetailsAfterLoad = true;
            return;
        }

        this.isTagDetailsLoading = true;

        this.loadTagDetails()
            .pipe(
                finalize(() => {
                    this.isTagDetailsLoading = false;
                    if (!this.isDestroyed && this.shouldRefreshTagDetailsAfterLoad) {
                        this.shouldRefreshTagDetailsAfterLoad = false;
                        this.reloadTags();
                    }
                }),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: (tags) => {
                    if (this.shouldRefreshTagDetailsAfterLoad) {
                        return;
                    }

                    this.tagDetailsResponses.set(this.applyOptimisticTagAssignments(tags));
                    this.hasLoadedTagDetails.set(true);
                },
                error: (error) => {
                    if (this.shouldRefreshTagDetailsAfterLoad) {
                        return;
                    }

                    this.errorMessage.set(
                        toFriendlyApiError(
                            error,
                            'Не удалось обновить теги. Проверьте подключение и попробуйте ещё раз.',
                        ),
                    );
                },
            });
    }

    private runMutation<T>(
        request$: Observable<T>,
        errorMessage: string,
        onSuccess: (response: T) => void,
        onError?: (error: unknown) => void,
        { reportGlobally = true } = {},
    ): void {
        if (this.isSaving()) {
            return;
        }

        this.isSaving.set(true);
        this.errorMessage.set('');

        request$
            .pipe(
                finalize(() => this.isSaving.set(false)),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: onSuccess,
                error: (error) => {
                    const friendlyMessage = toFriendlyApiError(error, errorMessage);
                    if (reportGlobally) this.errorMessage.set(friendlyMessage);
                    onError?.(error);
                },
            });
    }

    private prefillTransferRate(draft: TransferDraft): void {
        const requestId = ++this.transferRateRequestId;
        const fromAccount = this.accounts().find((account) => account.id === draft.fromAccountId);
        const toAccount = this.accounts().find((account) => account.id === draft.toAccountId);

        this.transferRateError.set('');

        if (!fromAccount || !toAccount || draft.fromAccountId === draft.toAccountId) {
            this.isTransferRateLoading.set(false);
            return;
        }

        if (fromAccount.currencyCode === toAccount.currencyCode) {
            this.transferDraft.update((value) => ({
                ...value,
                rate: null,
            }));
            this.isTransferRateLoading.set(false);
            return;
        }

        this.isTransferRateLoading.set(true);

        this.homeApi
            .getTransferRate(draft.fromAccountId, draft.toAccountId)
            .pipe(
                finalize(() => {
                    if (requestId === this.transferRateRequestId) {
                        this.isTransferRateLoading.set(false);
                    }
                }),
                takeUntilDestroyed(this.destroyRef),
            )
            .subscribe({
                next: (response) => {
                    const current = this.transferDraft();

                    if (
                        requestId !== this.transferRateRequestId ||
                        current.fromAccountId !== draft.fromAccountId ||
                        current.toAccountId !== draft.toAccountId
                    ) {
                        return;
                    }

                    this.transferDraft.set({
                        ...current,
                        rate: response.rate,
                    });
                },
                error: (error) => {
                    if (requestId !== this.transferRateRequestId) {
                        return;
                    }

                    const message = toFriendlyApiError(
                        error,
                        'Не удалось получить курс. Можно указать курс вручную.',
                    );
                    this.transferRateError.set(message);
                    this.errorMessage.set(message);
                },
            });
    }

    private convertTransactionAmount(transaction: TransactionResponse): number {
        return this.convertAccountAmount(
            transaction.account.id,
            transaction.amount,
            transaction.account.currencyCode,
        );
    }

    private convertAnalyticsTransactionAmount(transaction: TransactionResponse): number {
        return this.analyticsSelectedAccountId() === 'all'
            ? this.convertTransactionAmount(transaction)
            : transaction.amount;
    }

    private convertAccountAmount(
        accountId: string,
        amount: number,
        currency = this.accountsById().get(accountId)?.currencyCode,
    ): number {
        return currency === this.applicationCurrencyCode()
            ? amount
            : amount * (this.exchangeRatesByAccountId().get(accountId) ?? NaN);
    }

    private convertAnalyticsAccountAmount(accountId: string, amount: number): number {
        if (this.analyticsSelectedAccountId() !== 'all') {
            return amount;
        }

        return this.convertAccountAmount(accountId, amount);
    }

    private setApplicationCurrency(currencyCode: string): void {
        this.applicationCurrencyCodeSignal.set(currencyCode);
        this.newAccountCurrency.set(currencyCode);
        writeStoredApplicationCurrencyCode(currencyCode);
    }

    private resolvePayloadApplicationCurrencyCode(
        currentUser: CurrentUserResponse,
        accounts: AccountResponse[],
    ): string {
        return this.resolveApplicationCurrencyCode(
            readStoredApplicationCurrencyCode() ?? currentUser.applicationCurrencyCode,
            accounts,
        );
    }

    private resolveApplicationCurrencyCode(
        currencyCode: string | null | undefined,
        accounts: AccountResponse[],
    ): string {
        // Display ordering must not change the fallback currency used in calculations.
        const defaultAccount =
            accounts.find(isPrimaryAccountResponse) ??
            [...accounts].sort((left, right) => left.name.localeCompare(right.name, 'ru'))[0];
        const savedCurrencyCode = currencyCode ? toSupportedCurrencyCode(currencyCode) : null;

        return savedCurrencyCode || defaultAccount?.currencyCode || 'BYN';
    }

    private sortAccounts(accounts: ReadonlyArray<AccountResponse>): AccountResponse[] {
        return sortAccountsForDisplay(accounts, this.accountSortMode());
    }

    private ensureSelectedAccountExists(): void {
        if (!this.canUseAccountFilter(this.selectedAccountId())) {
            this.selectedAccountId.set('all');
        }

        if (!this.canUseAccountFilter(this.accountsSelectedAccountId())) {
            this.accountsSelectedAccountId.set('all');
        }

        if (!this.canUseAccountFilter(this.analyticsSelectedAccountId())) {
            this.analyticsSelectedAccountId.set('all');
        }
    }

    private selectedAccountIdForAccounts(accounts: ReadonlyArray<AccountResponse>): string {
        const selectedAccountId = this.selectedAccountId();

        if (
            selectedAccountId !== 'all' &&
            !accounts.some((account) => account.id === selectedAccountId)
        ) {
            return 'all';
        }

        return selectedAccountId;
    }

    private accountFilterIdForAccounts(
        accountId: string,
        accounts: ReadonlyArray<AccountResponse>,
    ): string {
        if (accountId !== 'all' && !accounts.some((account) => account.id === accountId)) {
            return 'all';
        }

        return accountId;
    }

    private canUseAccountFilter(accountId: string): boolean {
        return (
            accountId === 'all' ||
            this.accountResponses().some((account) => account.id === accountId)
        );
    }

    private resolveBalanceDisplayAccountId(accountId: string | null): string {
        if (accountId === ALL_ACCOUNTS_BALANCE_ID) {
            return ALL_ACCOUNTS_BALANCE_ID;
        }

        if (accountId && this.accounts().some((account) => account.id === accountId)) {
            return accountId;
        }

        return this.primaryAccount()?.id ?? this.accounts()[0]?.id ?? ALL_ACCOUNTS_BALANCE_ID;
    }

    private isAssignableTagCategory(categoryId: string): boolean {
        return this.allCategoryOptions().some((category) => category.value === categoryId);
    }

    private applyTagCategoryAssignment(tagId: string, categoryIds: ReadonlyArray<string>): void {
        const nextCategoryIds = [...new Set(categoryIds)];

        this.optimisticTagCategoryIds.set(tagId, nextCategoryIds);
        this.tagDetailsResponses.set(
            this.tagDetailsResponses().map((tag) =>
                tag.id === tagId ? this.withTagCategories(tag, nextCategoryIds) : tag,
            ),
        );
    }

    private applyOptimisticTagAssignments(
        tags: ReadonlyArray<TagDetailsResponse>,
    ): TagDetailsResponse[] {
        return tags.map((tag) => {
            const categoryIds = this.optimisticTagCategoryIds.get(tag.id);

            if (!categoryIds) {
                return tag;
            }

            if (this.hasTagCategoryIds(tag, categoryIds)) {
                this.optimisticTagCategoryIds.delete(tag.id);
                return tag;
            }

            return this.withTagCategories(tag, categoryIds);
        });
    }

    private hasTagCategoryIds(
        tag: TagDetailsResponse,
        categoryIds: ReadonlyArray<string>,
    ): boolean {
        const actualIds = new Set(
            tag.categories.filter((category) => !category.isDeleted).map((category) => category.id),
        );
        const expectedIds = new Set(categoryIds);

        return (
            actualIds.size === expectedIds.size && [...expectedIds].every((id) => actualIds.has(id))
        );
    }

    private withTagCategories(
        tag: TagDetailsResponse,
        categoryIds: ReadonlyArray<string>,
    ): TagDetailsResponse {
        const existingById = new Map(tag.categories.map((category) => [category.id, category]));
        const categoryById = new Map(
            this.categoryResponses().map((category) => [category.id, category]),
        );
        const categories = categoryIds
            .map((categoryId): TagCategoryResponse | null => {
                const existing = existingById.get(categoryId);

                if (existing) {
                    return { ...existing, isDeleted: false };
                }

                const category = categoryById.get(categoryId);

                if (!category) {
                    return null;
                }

                return {
                    id: category.id,
                    name: category.name,
                    color: category.color,
                    type: category.type,
                    isDeleted: false,
                };
            })
            .filter((category): category is TagCategoryResponse => category !== null);

        return {
            ...tag,
            categories,
        };
    }

    private canSaveTransactionDraft(draft: TransactionDraft): boolean {
        if (!draft.accountId || !draft.categoryId || !isPositiveFiniteAmount(draft.amount)) {
            return false;
        }

        if (!this.accountResponses().some((account) => account.id === draft.accountId)) {
            return false;
        }

        const categoryOptions =
            draft.type === 'income' ? this.incomeCategoryOptions() : this.expenseCategoryOptions();

        return categoryOptions.some((category) => category.value === draft.categoryId);
    }

    private ensureDraftDefaults(): void {
        const draft = this.transactionDraft();
        const accounts = this.accounts();
        const categories =
            draft.type === 'income' ? this.incomeCategoryOptions() : this.expenseCategoryOptions();

        this.transactionDraft.set({
            ...draft,
            accountId: accounts.some((account) => account.id === draft.accountId)
                ? draft.accountId
                : (accounts[0]?.id ?? ''),
            categoryId: categories.some((category) => category.value === draft.categoryId)
                ? draft.categoryId
                : (categories[0]?.value ?? ''),
        });

        const accountOptions = this.accountOptions();
        const transferDraft = this.transferDraft();
        const nextFromAccountId = accountOptions.some(
            (option) => option.value === transferDraft.fromAccountId,
        )
            ? transferDraft.fromAccountId
            : (accountOptions[0]?.value ?? '');
        const nextToAccountId = accountOptions.some(
            (option) => option.value === transferDraft.toAccountId,
        )
            ? transferDraft.toAccountId
            : (accountOptions[1]?.value ?? accountOptions[0]?.value ?? '');
        const hasTransferPairChanged =
            transferDraft.fromAccountId !== nextFromAccountId ||
            transferDraft.toAccountId !== nextToAccountId;
        const nextTransferDraft = {
            fromAccountId: nextFromAccountId,
            toAccountId: nextToAccountId,
            amount: transferDraft.amount,
            rate: hasTransferPairChanged ? null : transferDraft.rate,
            rateIsInverted: hasTransferPairChanged ? undefined : transferDraft.rateIsInverted,
            description: transferDraft.description,
        };

        this.transferDraft.set(nextTransferDraft);

        if (this.activeTab() === 'accounts' && this.shouldPrefillTransferRate(nextTransferDraft)) {
            this.prefillTransferRate(nextTransferDraft);
        }
    }

    private shouldPrefillTransferRate(draft: TransferDraft): boolean {
        return Boolean(
            draft.fromAccountId &&
            draft.toAccountId &&
            !draft.rate &&
            draft.rateIsInverted === undefined,
        );
    }

    private filterByQuery<T>(
        items: ReadonlyArray<T>,
        pickText: (item: T) => string,
        rawQuery = this.searchQuery(),
    ): T[] {
        const query = rawQuery.trim().toLowerCase();

        if (!query) {
            return [...items];
        }

        return items.filter((item) => pickText(item).toLowerCase().includes(query));
    }

    private transactionCategoryOptions(type: 'Credit' | 'Debit'): MsSelectOption[] {
        return this.orderedCategoryResponses()
            .filter((category) => category.type === type)
            .map((category) => ({
                value: category.id,
                label: safeText(category.name, 'Категория без названия'),
                color: safeHexColor(category.color, CATEGORY_COLORS[0]),
            }));
    }

    private transactionsForMonth(month: Date): TransactionResponse[] {
        return this.transactionsByMonth().get(monthKey(month)) ?? [];
    }

    private buildCategoryMonthRows(
        months: Date[],
        type: 'income' | 'expense',
    ): AnalyticsCategoryMonthRow[] {
        const monthKeys = months.map((month) => monthKey(month));
        const categories = this.categoryResponses().filter((category) => {
            const isExpense = isExpenseCategory(category.type);

            return type === 'expense' ? isExpense : !isExpense;
        });

        return categories
            .flatMap((category) => {
                const cells = monthKeys.map((key, index) => {
                    const amounts = this.categoryMonthAmounts().get(category.id + ':' + key);
                    const value = amounts?.total ?? 0;
                    const converted = value ? formatMoney(value, this.analyticsCurrencyCode()) : '';
                    const unconverted = formatUnconvertedAmounts(amounts);

                    return {
                        label: compactMonthLabel(months[index]),
                        value,
                        formattedValue: [converted, unconverted].filter(Boolean).join(' · ') || '—',
                        hasUnconverted: !!unconverted,
                    };
                });
                const totalValue = cells.reduce((sum, cell) => sum + cell.value, 0);
                const hasUnconverted = cells.some((cell) => cell.hasUnconverted);
                if (!totalValue && !hasUnconverted) return [];

                const averageValue = this.averageActiveValue(cells.map((cell) => cell.value));

                return [
                    {
                        id: category.id,
                        name: category.name,
                        color: safeHexColor(category.color, CATEGORY_COLORS[0]),
                        type,
                        cells,
                        totalValue,
                        formattedTotal:
                            formatMoney(totalValue, this.analyticsCurrencyCode()) +
                            (hasUnconverted ? ' · неполный итог' : ''),
                        averageValue,
                        formattedAverage: averageValue
                            ? formatMoney(averageValue, this.analyticsCurrencyCode())
                            : '—',
                    },
                ];
            })
            .sort((left, right) => right.totalValue - left.totalValue);
    }

    private buildDebtMonthRows(months: Date[]): AnalyticsCategoryMonthRow[] {
        const selectedAccountId = this.analyticsSelectedAccountId();
        const transactions = this.debtTransactionResponses().filter(
            (transaction) =>
                selectedAccountId === 'all' || transaction.account.id === selectedAccountId,
        );
        const debtRows = [
            {
                id: 'owed-by-me',
                name: 'Я должен',
                color: CATEGORY_COLORS[2] ?? CATEGORY_COLORS[0],
                readValue: (totals: Map<DebtCategoryKind, number>) =>
                    calculateOutstandingDebt(totals.get('taken') ?? 0, totals.get('returned') ?? 0),
            },
            {
                id: 'owed-to-me',
                name: 'Мне должны',
                color: CATEGORY_COLORS[0],
                readValue: (totals: Map<DebtCategoryKind, number>) =>
                    calculateOutstandingDebt(totals.get('given') ?? 0, totals.get('received') ?? 0),
            },
        ];

        return debtRows
            .map((row) => {
                const cells = months.map((month) => {
                    const totals = calculateDebtTotalsUntilMonth(
                        transactions,
                        month,
                        (transaction) =>
                            knownAmount(this.convertAnalyticsTransactionAmount(transaction)),
                    );
                    const value = row.readValue(totals);

                    return {
                        label: compactMonthLabel(month),
                        value,
                        formattedValue: value
                            ? formatMoney(value, this.analyticsCurrencyCode())
                            : '—',
                    };
                });
                const totalValue = cells.at(-1)?.value ?? 0;
                const averageValue = this.averageActiveValue(cells.map((cell) => cell.value));

                return {
                    id: row.id,
                    name: row.name,
                    color: row.color,
                    type: 'debt' as const,
                    cells,
                    totalValue,
                    formattedTotal: formatMoney(totalValue, this.analyticsCurrencyCode()),
                    averageValue,
                    formattedAverage: averageValue
                        ? formatMoney(averageValue, this.analyticsCurrencyCode())
                        : '—',
                };
            })
            .filter((row) => row.totalValue > 0 || row.cells.some((cell) => cell.value > 0));
    }

    private buildMonthSummary(
        months: Date[],
        rows: ReadonlyArray<AnalyticsCategoryMonthRow>,
        options: { totalFromLastCell?: boolean } = {},
    ): AnalyticsCategoryMonthSummary {
        const cells = months.map((month, index) => {
            const value = rows.reduce((sum, row) => sum + (row.cells[index]?.value ?? 0), 0);

            return {
                label: compactMonthLabel(month),
                value,
                formattedValue: value ? formatMoney(value, this.analyticsCurrencyCode()) : '—',
            };
        });
        const totalValue = options.totalFromLastCell
            ? (cells.at(-1)?.value ?? 0)
            : cells.reduce((sum, cell) => sum + cell.value, 0);
        const averageValue = this.averageActiveValue(cells.map((cell) => cell.value));

        return {
            cells,
            totalValue,
            formattedTotal:
                totalValue || (options.totalFromLastCell && rows.length > 0)
                    ? formatMoney(totalValue, this.analyticsCurrencyCode())
                    : '—',
            averageValue,
            formattedAverage: averageValue
                ? formatMoney(averageValue, this.analyticsCurrencyCode())
                : '—',
        };
    }

    private averageActiveValue(values: ReadonlyArray<number>): number {
        const activeValues = values.filter((value) => value > 0);

        if (!activeValues.length) {
            return 0;
        }

        const total = activeValues.reduce((sum, value) => sum + value, 0);

        return Math.round((total / activeValues.length) * 100) / 100;
    }

    private transactionQuery(selectedAccountId = this.selectedAccountId()): {
        accountId?: string;
        fromDate: string;
        toDate: string;
        search?: string;
    } {
        const monthStart = this.selectedMonth();
        const nextMonthStart = addMonths(monthStart, 1);
        const search = this.searchQuery();

        return {
            accountId: selectedAccountId === 'all' ? undefined : selectedAccountId,
            fromDate: toApiDateTime(monthStart),
            toDate: toApiDateTime(nextMonthStart),
            search: search || undefined,
        };
    }

    private yearTransactionQuery(): {
        fromDate: string;
        toDate: string;
    } {
        const yearStart = startOfYear(this.selectedMonth());
        const nextYearStart = addMonths(yearStart, 12);

        return {
            fromDate: toApiDateTime(yearStart),
            toDate: toApiDateTime(nextYearStart),
        };
    }

    private monthsForSelectedYear(): Date[] {
        return getYearMonths(this.selectedMonth());
    }

    private findTransactionDraft(transactionId: string): TransactionDraft | null {
        const transaction = this.transactionResponses().find((item) => item.id === transactionId);

        if (!transaction || this.isTransferTransaction(transaction)) {
            return null;
        }

        return this.transactionToDraft(transaction);
    }

    private transactionToDraft(transaction: TransactionResponse): TransactionDraft {
        return {
            type: isExpenseTransaction(transaction) ? 'expense' : 'income',
            accountId: transaction.account.id,
            categoryId: transaction.category.id,
            amount: Math.abs(transaction.amount),
            date: this.toDraftDate(transaction.date),
            description: transaction.description ?? '',
        };
    }

    private transactionItemToDraft(transaction: TransactionItem): TransactionDraft {
        return {
            type: transaction.tone,
            accountId: transaction.accountId,
            categoryId: transaction.categoryId,
            amount: transaction.amountValue,
            date: this.toDraftDate(transaction.dateValue),
            description: transaction.description,
        };
    }

    private isTransferTransaction(transaction: TransactionResponse): boolean {
        return (
            transaction.category.type === 'TransferIncome' ||
            transaction.category.type === 'TransferExpense'
        );
    }

    private toDraftDate(value: string): string {
        const trimmed = value.trim();
        const apiDateTimeInput = toApiDateTimeInputValue(trimmed);

        if (apiDateTimeInput) {
            return apiDateTimeInput;
        }

        const date = new Date(trimmed);

        return Number.isFinite(date.getTime())
            ? toIsoDateTimeLocal(date)
            : this.defaultDateForSelectedMonth();
    }

    private transactionMonthKey(value: string): string {
        return apiDateMonthKey(value) ?? monthKey(new Date(value));
    }

    private getDefaultTransactionDraft(): TransactionDraft {
        const accounts = this.accounts();
        const type = this.defaultTransactionType();
        const categories =
            type === 'income' ? this.incomeCategoryOptions() : this.expenseCategoryOptions();

        return {
            type,
            accountId: accounts[0]?.id ?? '',
            categoryId: categories[0]?.value ?? '',
            amount: 0,
            date: this.defaultDateForSelectedMonth(),
            description: '',
        };
    }

    private getEmptyTransactionDraft(): TransactionDraft {
        return {
            type: this.defaultTransactionType(),
            accountId: '',
            categoryId: '',
            amount: 0,
            date: toIsoDateTimeLocal(new Date()),
            description: '',
        };
    }

    private defaultDateForSelectedMonth(): string {
        const selectedMonth = this.selectedMonth();
        const today = new Date();

        if (
            selectedMonth.getFullYear() === today.getFullYear() &&
            selectedMonth.getMonth() === today.getMonth()
        ) {
            return toIsoDateTimeLocal(today);
        }

        const selectedMonthWithCurrentTime = new Date(selectedMonth);
        selectedMonthWithCurrentTime.setHours(today.getHours(), today.getMinutes(), 0, 0);

        return toIsoDateTimeLocal(selectedMonthWithCurrentTime);
    }
}
