import { BudgetItemResponse, TransactionResponse } from '../../../data-access/home-api.models';
import { readApiDateParts } from '../../home-date.utils';
import { resolveCurrencyPrecision } from '../../home-formatters';
import { isExpenseOperationTransaction } from '../../home-page.mappers';
import { AccountBalanceItem, CategoryBreakdownItem } from '../../home-page.models';

export type PlanAccount = Pick<AccountBalanceItem, 'id' | 'name' | 'currencyCode'>;
export type PlanCategory = Pick<CategoryBreakdownItem, 'id' | 'name' | 'color'>;

export interface PlanRow {
    category: PlanCategory;
    average: number | null;
    planned: number;
    spent: number;
    remaining: number;
    progress: number;
}

export function buildExpensePlans(
    accounts: readonly PlanAccount[],
    categories: readonly PlanCategory[],
    transactions: readonly TransactionResponse[],
    budgets: readonly BudgetItemResponse[],
    month: Date,
    today = new Date(),
) {
    const year = month.getFullYear();
    const selected = month.getMonth() + 1;
    const historyEnd =
        year === today.getFullYear()
            ? Math.min(selected, today.getMonth() + 1)
            : year < today.getFullYear()
              ? selected
              : 1;
    const groups = new Map(
        accounts.map((account) => [
            account.id,
            {
                account,
                scale: 10 ** resolveCurrencyPrecision(account.currencyCode),
                months: new Set<number>(),
                totals: new Map<string, { past: number; current: number }>(),
                limits: new Map<string, number>(),
            },
        ]),
    );

    const categoryIds = new Set(categories.map((category) => category.id));
    for (const budget of budgets) {
        if (!categoryIds.has(budget.categoryId)) continue;
        const group = groups.get(budget.accountId);
        if (group) group.limits.set(budget.categoryId, Math.round(budget.amount * group.scale));
    }
    for (const transaction of transactions) {
        const group = groups.get(transaction.account.id);
        if (!group || !transaction.amount || !isExpenseOperationTransaction(transaction)) continue;
        const date = readApiDateParts(transaction.date);
        if (!date || date.year !== year || (date.month !== selected && date.month >= historyEnd))
            continue;

        const amount = Math.round(Math.abs(transaction.amount) * group.scale);
        const id = transaction.category.id;
        const totals = group.totals.get(id) ?? { past: 0, current: 0 };
        if (date.month === selected) {
            totals.current += amount;
        } else {
            // Each active month on the account contributes, even when this category was unused.
            group.months.add(date.month);
            totals.past += amount;
        }
        group.totals.set(id, totals);
    }

    return Array.from(groups.values(), ({ account, scale, months, totals, limits }) => {
        let planned = 0;
        let history = 0;
        let spent = 0;
        let unplanned = 0;
        for (const [id, amounts] of totals) {
            history += amounts.past;
            spent += amounts.current;
            if (!limits.has(id)) unplanned += amounts.current;
        }
        const rows: PlanRow[] = categories.map((category) => {
            const amount = limits.get(category.id) ?? 0;
            const { current, past } = totals.get(category.id) ?? { current: 0, past: 0 };
            planned += amount;
            return {
                category,
                average: past && months.size ? Math.round(past / months.size) / scale : null,
                planned: amount / scale,
                spent: current / scale,
                remaining: (amount - current) / scale,
                progress: amount ? Math.min(100, (100 * current) / amount) : 0,
            };
        });
        rows.sort(
            (a, b) =>
                b.planned - a.planned || b.spent - a.spent || (b.average ?? 0) - (a.average ?? 0),
        );
        return {
            account,
            months: months.size,
            average: months.size ? Math.round(history / months.size) / scale : null,
            planned: planned / scale,
            spent: spent / scale,
            remaining: (planned - spent) / scale,
            unplanned: unplanned / scale,
            visibleRows: rows.filter((row) => row.planned || row.spent || row.average),
            plannedCount: rows.filter((row) => row.planned).length,
            available: rows.filter((row) => !row.planned),
        };
    });
}
