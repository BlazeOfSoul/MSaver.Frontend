import { BudgetItemResponse, TransactionResponse } from '../../../data-access/home-api.models';
import { buildExpensePlans } from './expense-plan.model';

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
    it('includes spending outside the plan and compares to completed months with expenses on this account', () => {
        const [plan, other] = buildExpensePlans(
            [card, cash],
            [food, cafe],
            [
                purchase(1, 25),
                purchase(1, 5),
                purchase(3, 10, cafe),
                purchase(4, 46),
                purchase(4, 0.1, cafe),
                purchase(4, 0.2, cafe),
                purchase(2, 102, food, cash),
                purchase(3, 101, food, cash),
                purchase(2, 100, { ...food, name: 'Дано в долг (-)' }),
                { ...purchase(2, 200), category: { ...food, type: 'TransferExpense' } },
                purchase(2, -500),
                purchase(5, 800),
            ],
            [limit],
            new Date(2025, 3, 1),
            new Date(2025, 7, 10),
        );

        expect(plan).toMatchObject({
            months: 2,
            average: 20,
            planned: 40,
            spent: 46.3,
            remaining: -6.3,
            unplanned: 0.3,
        });
        expect(plan.visibleRows[0]).toMatchObject({ average: 15, remaining: -6, progress: 100 });
        expect(plan.available).toEqual([expect.objectContaining({ category: cafe, average: 5 })]);
        expect(other).toMatchObject({ average: 102, planned: 0, spent: 0 });
    });

    it('counts expenses left by removed categories even when they had a limit', () => {
        const [plan] = buildExpensePlans(
            [card],
            [cafe],
            [purchase(4, 17)],
            [limit],
            new Date(2025, 3, 1),
        );
        expect(plan).toMatchObject({ planned: 0, spent: 17, unplanned: 17 });
    });

    it('excludes the unfinished current month for future plans and never averages across years', () => {
        const now = new Date(2025, 1, 15);
        const transactions = [purchase(1, 12), purchase(2, 700), purchase(3, 500)];
        const [future] = buildExpensePlans(
            [card],
            [food],
            transactions,
            [],
            new Date(2025, 3, 1),
            now,
        );
        expect(future.average).toBe(12);
        const [january] = buildExpensePlans(
            [card],
            [food],
            transactions,
            [],
            new Date(2026, 0, 1),
            now,
        );
        expect(january).toMatchObject({ months: 0, average: null, spent: 0, visibleRows: [] });
        expect(january.available[0].average).toBeNull();
    });
});
