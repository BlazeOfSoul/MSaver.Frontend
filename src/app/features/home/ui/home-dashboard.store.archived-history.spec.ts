import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { PrivateDataCache } from '../../../core/cache/private-data-cache';
import { AuthStore } from '../../auth/data-access/auth.store';
import {
    AccountResponse,
    CategoryResponse,
    PagedResponse,
    TransactionResponse,
    TransferRateResponse,
} from '../data-access/home-api.models';
import { HomeApiService } from '../data-access/home-api.service';
import { HomeDashboardStore } from './home-dashboard.store';
import { formatMoney } from './home-formatters';

const main: AccountResponse = {
    id: 'main',
    name: 'Основной счёт',
    currencyCode: 'BYN',
    currentBalance: 3,
    color: null,
    isArchived: false,
    isPrimary: true,
};
const thailand: AccountResponse = {
    id: 'thailand',
    name: 'Таиланд',
    currencyCode: 'THB',
    currentBalance: 0,
    color: null,
    isArchived: false,
};
const food: CategoryResponse = { id: 'food', name: 'Еда', type: 'Debit', color: '#356d5a' };
const refund: CategoryResponse = {
    id: 'refund',
    name: 'Возврат',
    type: 'Credit',
    color: '#45b700',
};

function page<T>(items: T[]): PagedResponse<T> {
    return {
        items,
        page: 1,
        size: items.length,
        totalCount: items.length,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
    };
}

function operation(
    id: string,
    account: AccountResponse,
    category: CategoryResponse,
    amount: number,
): TransactionResponse {
    return {
        id,
        account,
        category,
        amount,
        date: new Date(2026, 11, 10, 12).toISOString(),
        description: id,
    };
}

function transactions(isArchived: boolean): TransactionResponse[] {
    const account = { ...thailand, isArchived };
    return [
        operation('refund-byn', main, refund, 5),
        operation('meal-byn', main, food, -2),
        operation('refund-thb', account, refund, 100),
        operation('meal-thb', account, food, -100),
    ];
}

function setup(isArchived: boolean) {
    let archived = isArchived;
    let deleted = false;
    const api = {
        getAccounts: vi.fn(({ isArchived }: { isArchived?: boolean }) =>
            isArchived
                ? of(page(archived && !deleted ? [{ ...thailand, isArchived: true }] : []))
                : of(page(archived ? [main] : [main, thailand])),
        ),
        getCurrentUser: vi.fn(() =>
            of({ id: 'test-user', username: 'Test', email: 'test@example.com' }),
        ),
        getCategories: vi.fn(() => of(page([food, refund]))),
        getCategoryOrder: vi.fn(() => of({ categoryIds: [] })),
        getTransactions: vi.fn((_query: Parameters<HomeApiService['getTransactions']>[0]) =>
            of(
                page(
                    transactions(archived).filter((t) => !deleted || t.account.id !== thailand.id),
                ),
            ),
        ),
        getMonthBalance: vi.fn((id: string, year: number, month: number) => {
            const account = id === main.id ? main : thailand;
            return of({
                accountId: id,
                accountName: account.name,
                currencyCode: account.currencyCode,
                openingBalance: 0,
                monthChange: account.currentBalance,
                closingBalance: account.currentBalance,
                year,
                month,
            });
        }),
        getTransferRate: vi.fn(() =>
            of<TransferRateResponse>({ rate: 0.1, fromCurrencyCode: 'THB', toCurrencyCode: 'BYN' }),
        ),
        getExchangeRate: vi.fn((fromCurrencyCode: string, toCurrencyCode: string) =>
            of<TransferRateResponse>({
                rate: fromCurrencyCode === 'THB' ? 0.1 : 10,
                fromCurrencyCode,
                toCurrencyCode,
            }),
        ),
        deleteArchivedAccount: vi.fn((id: string) => {
            deleted = true;
            return of(id);
        }),
        deleteAccount: vi.fn((id: string) => {
            archived = true;
            return of(id);
        }),
        restoreAccount: vi.fn((id: string) => {
            archived = false;
            return of(id);
        }),
    };
    TestBed.configureTestingModule({
        providers: [
            HomeDashboardStore,
            { provide: HomeApiService, useValue: api },
            { provide: AuthStore, useValue: { userId: () => 'test-user' } },
            { provide: PrivateDataCache, useValue: { read: () => null, write: vi.fn() } },
        ],
    });
    const dashboard = TestBed.inject(HomeDashboardStore);
    dashboard.selectedMonth.set(new Date(2026, 11, 1));
    return { api, dashboard };
}

describe('Archived account history', () => {
    beforeEach(() => {
        localStorage.removeItem('msaver:application-currency');
    });

    it('removes only archived data after confirmation succeeds and supports retry', () => {
        const { api, dashboard } = setup(true);
        dashboard.loadDashboard();
        dashboard.loadAccountArchive();
        dashboard.deleteArchivedAccount(main.id);
        expect(api.deleteArchivedAccount).not.toHaveBeenCalled();
        api.deleteArchivedAccount.mockReturnValueOnce(throwError(() => new Error('offline')));
        dashboard.deleteArchivedAccount(thailand.id);
        expect(dashboard.accountArchive()).toMatchObject({ deleteError: expect.any(String) });
        expect(dashboard.transactions()).toHaveLength(4);
        dashboard.deleteArchivedAccount(thailand.id);
        dashboard.deleteArchivedAccount(thailand.id);
        expect(api.deleteArchivedAccount).toHaveBeenCalledTimes(2);
        expect(dashboard.accountArchive()).toMatchObject({
            accounts: [],
            deletedName: thailand.name,
        });
        expect(dashboard.transactions()).toHaveLength(2);
        expect(dashboard.categoryMonthTable().expenseRows[0].cells[11].value).toBe(2);
    });

    it('recalculates the saved operations after the journal loads and preserves their original amounts', () => {
        const { api, dashboard } = setup(true);
        const history = new Subject<PagedResponse<TransactionResponse>>();
        api.getTransactions.mockReturnValueOnce(of(page(transactions(true))));
        api.getTransactions.mockReturnValueOnce(history.asObservable());

        dashboard.loadDashboard();

        expect(dashboard.summaryReady()).toBe(false);
        expect(dashboard.transactions().find((item) => item.id === 'meal-thb')?.amountLabel).toBe(
            '-' + formatMoney(100, 'THB'),
        );

        history.next(page(transactions(true)));
        history.complete();

        expect(dashboard.summaryReady()).toBe(true);
        expect(api.getTransferRate).not.toHaveBeenCalled();
        expect(api.getExchangeRate).toHaveBeenCalledExactlyOnceWith('THB', 'BYN');
        expect(dashboard.accounts().map((account) => account.id)).toEqual([main.id]);
        expect(dashboard.summaryCards().find((card) => card.id === 'income')?.value).toBe(
            '+' + formatMoney(15, 'BYN'),
        );
        expect(dashboard.summaryCards().find((card) => card.id === 'expense')?.value).toBe(
            '-' + formatMoney(12, 'BYN'),
        );
        expect(dashboard.analyticsExpenseCategories()).toEqual([
            expect.objectContaining({ id: food.id, amountValue: 12 }),
        ]);
        expect(dashboard.categoryMonthTable().expenseRows[0].cells[11].value).toBe(12);
    });

    it('keeps totals and history after archiving a zero-balance account', () => {
        const { api, dashboard } = setup(false);
        dashboard.loadDashboard();
        const journal = dashboard.transactions();

        expect(api.getTransferRate).toHaveBeenCalledExactlyOnceWith(thailand.id, main.id);
        const before = dashboard.summaryCards().find((card) => card.id === 'expense')?.value;

        dashboard.deleteAccount(thailand.id);

        expect(api.deleteAccount).toHaveBeenCalledExactlyOnceWith(thailand.id);
        expect(api.getExchangeRate).toHaveBeenCalledExactlyOnceWith('THB', 'BYN');
        expect(dashboard.transactions()).toEqual(journal);
        expect(dashboard.accounts().map((account) => account.id)).toEqual([main.id]);
        expect(dashboard.summaryCards().find((card) => card.id === 'expense')?.value).toBe(before);
        expect(dashboard.exchangeRateNotice()).toBe('');
    });

    it('loads the archive on demand and makes a restored account available without duplicating history', () => {
        const { api, dashboard } = setup(true);
        dashboard.loadDashboard();
        const journal = dashboard.transactions();
        expect(api.getAccounts).toHaveBeenCalledExactlyOnceWith({ page: 1 });
        dashboard.loadAccountArchive();
        expect(api.getAccounts).toHaveBeenLastCalledWith({ page: 1, isArchived: true });
        expect(dashboard.accountArchive()).toMatchObject({
            status: 'ready',
            accounts: [{ id: thailand.id, balanceLabel: formatMoney(0, 'THB') }],
        });
        expect(dashboard.accountOptions().map((option) => option.value)).toEqual([main.id]);

        dashboard.restoreAccount(main.id);
        dashboard.restoreAccount(thailand.id);
        dashboard.restoreAccount(thailand.id);

        expect(api.restoreAccount).toHaveBeenCalledExactlyOnceWith(thailand.id);
        expect(dashboard.accountArchive()).toEqual({
            status: 'ready',
            accounts: [],
            restoredName: thailand.name,
        });
        expect(dashboard.accountOptions().map((option) => option.value)).toContain(thailand.id);
        expect(dashboard.transactions()).toEqual(journal);
    });

    it('keeps the archived account available for another attempt after a failed restore', () => {
        const { api, dashboard } = setup(true);
        dashboard.loadDashboard();
        api.getAccounts.mockReturnValueOnce(throwError(() => new Error('offline')));
        dashboard.loadAccountArchive();
        expect(dashboard.accountArchive()?.status).toBe('error');
        dashboard.loadAccountArchive();
        api.restoreAccount.mockReturnValueOnce(throwError(() => new Error('offline')));
        dashboard.restoreAccount(thailand.id);
        expect(dashboard.accountArchive()).toMatchObject({
            status: 'ready',
            accounts: [{ id: thailand.id }],
            restoreError: 'Не удалось восстановить счёт.',
        });
        expect(dashboard.accounts().map((account) => account.id)).toEqual([main.id]);
        dashboard.restoreAccount(thailand.id);
        expect(dashboard.accounts().map((account) => account.id)).toContain(thailand.id);
    });

    it('marks a partial total and still shows the original currency when a rate is unavailable', () => {
        const { api, dashboard } = setup(true);
        api.getExchangeRate.mockImplementationOnce(() => throwError(() => new Error('offline')));

        dashboard.loadDashboard();

        const expense = dashboard.summaryCards().find((card) => card.id === 'expense');
        expect(expense?.value).toBe('-' + formatMoney(2, 'BYN'));
        expect(expense?.helperLines).toEqual([
            'Неполный итог',
            'Без курса · ' + formatMoney(100, 'THB'),
        ]);
        expect(dashboard.exchangeRateNotice()).toContain('THB');
        expect(dashboard.analyticsExpenseCategories()[0]).toMatchObject({
            amountValue: 2,
            amount: expect.stringContaining(formatMoney(100, 'THB')),
        });
        expect(dashboard.categoryMonthTable().expenseRows[0].cells[11].value).toBe(2);

        dashboard.setApplicationCurrencyCode('THB');

        expect(api.getExchangeRate).toHaveBeenLastCalledWith('BYN', 'THB');
        expect(dashboard.exchangeRateNotice()).toBe('');
        expect(dashboard.summaryCards().find((card) => card.id === 'expense')?.value).toBe(
            '-' + formatMoney(120, 'THB'),
        );
    });
});
