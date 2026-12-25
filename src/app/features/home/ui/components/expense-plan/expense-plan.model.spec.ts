import { BudgetItemResponse, TransactionResponse } from '../../../data-access/home-api.models';
import { buildExpensePlan } from './expense-plan.model';

const food = { id: 'food', name: 'Продукты', color: '#188c35' };
const cafe = { id: 'cafe', name: 'Кафе', color: '#883355' };
const card = { id: 'card', name: 'Карта', currencyCode: 'BYN' };
const cash = { id: 'cash', name: 'Наличные', currencyCode: 'JPY' };
const limit: BudgetItemResponse = {
    accountId: card.id,
    accountName: card.name,
    currencyCode: card.currencyCode,
    categoryId: food.id,
    categoryName: food.name,
    categoryColor: food.color,
    amount: 40,
    spentAmount: 46,
    remainingAmount: -6,
    progress: 115,
};
function purchase(
    month: number,
    amount: number,
    category = food,
    account = card,
): TransactionResponse {
    return {
        id: 'test',
        date: '2025-' + String(month).padStart(2, '0') + '-15T12:00:00Z',
        amount: -amount,
        account: { ...account, color: null, isArchived: false },
        category: { ...category, type: 'Debit' },
        description: '',
    };
}

describe('monthly expense plan', () => {
    const month = new Date(2025, 3, 1);
    const rates = new Map([['cash', 0.02]]);
    it('sums accounts and falls back to completed months including zeros, sorting by remainder', () => {
        const plan = buildExpensePlan(
            [food, cafe],
            [
                purchase(1, 25),
                purchase(1, 5),
                purchase(2, 300, food, cash),
                purchase(3, 30, cafe),
                purchase(4, 10),
                purchase(4, 200, food, cash),
                purchase(4, 0.1, cafe),
                purchase(4, 0.2, cafe),
                purchase(2, 100, { ...food, name: 'Дано в долг (-)' }),
                { ...purchase(2, 200), category: { ...food, type: 'TransferExpense' } },
                purchase(2, -500),
                purchase(5, 800),
            ],
            [],
            month,
            'BYN',
            rates,
            new Date(2025, 7, 10),
        );
        expect(plan).toMatchObject({ planned: 22, spent: 14.3, remaining: 7.7, percent: 65 });
        expect(plan.rows).toHaveLength(2);
        expect(plan.rows[0]).toMatchObject({
            category: food,
            average: 12,
            planned: 12,
            spent: 14,
            remaining: -2,
            progress: 100,
        });
        expect(plan.rows[0].operations).toHaveLength(2);
        expect(plan.rows[1]).toMatchObject({
            category: cafe,
            average: 10,
            spent: 0.3,
            remaining: 9.7,
        });
    });

    it('uses the sum of manual amounts instead of adding it to the suggestion', () => {
        const plan = buildExpensePlan(
            [food],
            [purchase(1, 30), purchase(4, 45)],
            [limit, { ...limit, accountId: 'cash', currencyCode: 'JPY', amount: 150 }],
            month,
            'BYN',
            rates,
        );
        expect(plan.rows[0]).toMatchObject({ planned: 43, average: 10, remaining: -2 });
        expect(plan.planned).toBe(43);
    });

    it('includes spending left by removed categories, and reports unavailable currencies', () => {
        const plan = buildExpensePlan(
            [cafe],
            [purchase(4, 17), purchase(4, 130, cafe, cash)],
            [limit],
            month,
            'BYN',
            new Map(),
        );
        expect(plan).toMatchObject({
            planned: 0,
            spent: 17,
            remaining: -17,
            uncategorized: 17,
            missingRates: ['JPY'],
        });
        expect(plan.rows[0]).toMatchObject({ category: cafe, planned: 0, spent: 0 });
    });

    it('uses the entire previous year in January and keeps that average during the year', () => {
        const now = new Date(2026, 0, 15);
        const transactions = [
            purchase(9, 600),
            purchase(10, 12),
            purchase(11, 24),
            purchase(12, 30),
            { ...purchase(1, 900), date: '2026-01-03T11:00:00Z' },
        ];
        const january = buildExpensePlan(
            [food],
            transactions,
            [],
            new Date(2026, 0, 1),
            'BYN',
            rates,
            now,
        );
        expect(january).toMatchObject({ planned: 55.5, spent: 900 });
        const future = buildExpensePlan(
            [food],
            transactions,
            [],
            new Date(2026, 3, 1),
            'BYN',
            rates,
            now,
        );
        expect(future).toMatchObject({ planned: 55.5, spent: 0 });
        expect(future.rows[0].history).toHaveLength(12);
        expect(future.rows[0].history.slice(8).map((m) => m.amount)).toEqual([600, 12, 24, 30]);
    });

    it('selects the averaging period per category, preserving manual amounts and excluding other years', () => {
        const transactions = [
            { ...purchase(1, 120), date: '2024-01-01' },
            { ...purchase(12, 6000, food, cash), date: '2024-12-31' },
            { ...purchase(1, 9999, cafe), date: '2023-12-31' },
            {
                ...purchase(1, 750, cafe),
                date: '2024-02-01',
                category: { ...cafe, type: 'TransferExpense' as const },
            },
            purchase(1, 700),
            purchase(1, 30, cafe),
            purchase(4, 25, cafe),
            purchase(5, 65, cafe),
            purchase(6, 1000, cafe),
            purchase(7, 300, cafe),
        ];
        const plan = buildExpensePlan(
            [food, cafe],
            transactions,
            [limit],
            new Date(2025, 5, 1),
            'BYN',
            rates,
            new Date(2025, 9, 15),
        );
        const groceries = plan.rows.find((row) => row.category.id === food.id)!;
        const coffee = plan.rows.find((row) => row.category.id === cafe.id)!;
        expect(groceries).toMatchObject({ average: 20, planned: 40, spent: 0 });
        expect(groceries.history.map((entry) => entry.amount)).toEqual([
            120, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 120,
        ]);
        expect(coffee).toMatchObject({ average: 24, planned: 24, spent: 1000 });
        expect(coffee.history.map((entry) => entry.amount)).toEqual([30, 0, 0, 25, 65]);
        expect(plan.planned).toBe(64);
    });

    it('excludes the ongoing month and later months for next-year and future plans', () => {
        const today = new Date(2025, 4, 3);
        const history = [purchase(1, 50), purchase(4, 30), purchase(5, 650), purchase(6, 800)];
        for (const date of [new Date(2025, 7, 1), new Date(2026, 0, 1)]) {
            const plan = buildExpensePlan([food], history, [], date, 'BYN', rates, today);
            expect(plan.rows[0]).toMatchObject({ average: 20, planned: 20, spent: 0 });
            expect(plan.rows[0].history.map((m) => m.amount)).toEqual([50, 0, 0, 30]);
        }
    });

    it('does not use January expenses as a forecast without history', () => {
        const plan = buildExpensePlan(
            [food],
            [purchase(1, 12)],
            [],
            new Date(2025, 0, 1),
            'BYN',
            rates,
            new Date(2025, 3, 7),
        );
        expect(plan.rows[0]).toMatchObject({ average: 0, planned: 0, spent: 12, history: [] });
    });
});
