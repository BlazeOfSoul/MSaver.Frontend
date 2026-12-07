import { TransactionResponse } from '../data-access/home-api.models';
import { buildAnalyticsDailyExpenses } from './home-analytics-index';

const food: TransactionResponse['category'] = {
    id: 'food',
    name: 'Еда',
    type: 'Debit',
    color: '#23c78b',
};

function transaction(overrides: Partial<TransactionResponse>): TransactionResponse {
    return {
        id: 'expense',
        amount: -10,
        date: '2024-02-29',
        description: '',
        category: food,
        account: {
            id: 'main',
            name: 'Основной',
            color: null,
            currencyCode: 'BYN',
            isArchived: false,
        },
        ...overrides,
    };
}

describe('buildAnalyticsDailyExpenses', () => {
    it('sums day and category stacks for the month, preserving empty and leap days', () => {
        const transport = {
            id: 'transport',
            name: 'Транспорт',
            type: 'Debit',
            color: '#4d8de2',
        } as const;
        const expenses = buildAnalyticsDailyExpenses(
            new Date(2024, 1, 1),
            [
                transaction({ id: 'first-day', amount: -5, date: '2024-02-01' }),
                transaction({ id: 'food-1', amount: -8 }),
                transaction({
                    id: 'food-2',
                    amount: -12,
                    date: new Date(2024, 1, 29, 0, 15).toISOString(),
                }),
                transaction({ id: 'transport', amount: -9, category: transport }),
                transaction({ id: 'transfer', category: { ...food, type: 'TransferExpense' } }),
                transaction({ id: 'income', amount: 10, category: { ...food, type: 'Credit' } }),
                transaction({ id: 'next-month', date: '2024-03-01' }),
            ],
            (item) => item.amount,
        );

        expect(expenses.days).toHaveLength(29);
        expect(expenses.days[0]).toMatchObject({ number: 1, total: 5 });
        expect(expenses.days[1]).toMatchObject({ number: 2, total: 0, categories: [] });
        expect(expenses.days[28]).toMatchObject({
            number: 29,
            total: 29,
            categories: [
                { id: 'food', total: 20 },
                { id: 'transport', total: 9 },
            ],
        });
        expect(expenses.datasets.map(({ label, data }) => [label, data[28]])).toEqual([
            ['Еда', 20],
            ['Транспорт', 9],
        ]);
        expect(expenses.total).toBe(34);
    });

    it('keeps expenses with a missing archived currency in the original currency', () => {
        const thailand = {
            id: 'thai',
            name: 'Таиланд',
            color: null,
            currencyCode: 'THB',
            isArchived: true,
        };
        const expenses = buildAnalyticsDailyExpenses(
            new Date(2024, 1, 1),
            [transaction({}), transaction({ id: 'thai-expense', account: thailand, amount: -250 })],
            (item) => (item.account.isArchived ? NaN : item.amount),
        );

        expect(expenses.total).toBe(10);
        expect(expenses.unconverted.get('THB')).toBe(250);
        expect(expenses.days[28].unconverted.get('THB')).toBe(250);
        expect(expenses.days[28].categories[0].unconverted.get('THB')).toBe(250);
        expect(expenses.datasets[0].data[28]).toBe(10);
    });
});
