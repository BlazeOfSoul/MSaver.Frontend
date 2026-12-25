import { BudgetItemResponse, TransactionResponse } from '../../../data-access/home-api.models';
import { readApiDateParts } from '../../home-date.utils';
import { resolveCurrencyPrecision } from '../../home-formatters';
import { isExpenseOperationTransaction } from '../../home-page.mappers';
import { AccountBalanceItem, CategoryBreakdownItem } from '../../home-page.models';

export type PlanAccount = Pick<AccountBalanceItem, 'id' | 'currencyCode' | 'isPrimary'>;
export type PlanCategory = Pick<CategoryBreakdownItem, 'id' | 'name' | 'color'>;

export function planRate(
    code: string,
    id: string,
    currency: string,
    rates: ReadonlyMap<string, number>,
) {
    if (code === currency) return 1;
    const rate = rates.get(id);
    return rate && rate > 0 && Number.isFinite(rate) ? rate : null;
}

export function buildExpensePlan(
    categories: readonly PlanCategory[],
    transactions: readonly TransactionResponse[],
    budgets: readonly BudgetItemResponse[],
    month: Date,
    currency: string,
    rates: ReadonlyMap<string, number>,
    today = new Date(),
) {
    const scale = 10 ** resolveCurrencyPrecision(currency);
    const year = month.getFullYear();
    const previousYear = year - 1;
    // History starts in January of the preceding year and ends before both the
    // selected month and the unfinished calendar month.
    const completed = Math.max(
        0,
        Math.min(
            12 + month.getMonth(),
            (today.getFullYear() - previousYear) * 12 + today.getMonth(),
        ),
    );
    const missingRates = new Set<string>();
    const totals = new Map(
        categories.map((category) => [
            category.id,
            {
                category,
                history: Array<number>(completed).fill(0),
                current: 0,
                manual: 0,
                limits: [] as BudgetItemResponse[],
                operations: [] as {
                    date: string;
                    description: string;
                    amount: number;
                    time: number;
                }[],
            },
        ]),
    );

    for (const budget of budgets) {
        const row = totals.get(budget.categoryId);
        if (!row) continue;
        row.limits.push(budget);
        const rate = planRate(budget.currencyCode, budget.accountId, currency, rates);
        if (rate === null) missingRates.add(budget.currencyCode);
        else row.manual += Math.round(budget.amount * rate * scale);
    }

    let spent = 0;
    let uncategorized = 0;
    for (const tx of transactions) {
        if (!tx.amount || !isExpenseOperationTransaction(tx)) continue;
        const date = readApiDateParts(tx.date);
        if (!date) continue;
        const selected = date.year === year && date.month === month.getMonth() + 1;
        const offset = (date.year - previousYear) * 12 + date.month - 1;
        if (!selected && (offset < 0 || offset >= completed)) continue;
        const rate = planRate(tx.account.currencyCode, tx.account.id, currency, rates);
        if (rate === null) {
            missingRates.add(tx.account.currencyCode);
            continue;
        }
        const amount = Math.round(Math.abs(tx.amount) * rate * scale);
        const row = totals.get(tx.category.id);
        if (!selected) {
            if (row) row.history[offset] += amount;
            continue;
        }
        spent += amount;
        if (!row) {
            uncategorized += amount;
            continue;
        }
        row.current += amount;
        row.operations.push({
            date: tx.date,
            description: tx.description?.trim() || tx.category.name,
            amount: amount / scale,
            time: date.day * 1440 + date.hour * 60 + date.minute,
        });
    }

    let planned = 0;
    const rows = Array.from(totals.values(), (row) => {
        // Pick the period per category, after combining all accounts. Keep zero
        // months in the denominator so seasonal purchases are spread over the year.
        const previous = row.history.slice(0, 12);
        const hasPrevious = previous.some((amount) => amount > 0);
        const amounts = hasPrevious ? previous : row.history.slice(12);
        const historyYear = hasPrevious ? previousYear : year;
        const total = amounts.reduce((sum, amount) => sum + amount, 0);
        const average = total ? Math.round(total / amounts.length) : 0;
        const limit = row.limits.length ? row.manual : average;
        planned += limit;
        return {
            category: row.category,
            limits: row.limits,
            history: total
                ? amounts.map((value, index) => ({
                      month: new Date(historyYear, index, 1),
                      amount: value / scale,
                  }))
                : [],
            operations: row.operations.sort((a, b) => b.time - a.time),
            average: average / scale,
            planned: limit / scale,
            spent: row.current / scale,
            remaining: (limit - row.current) / scale,
            progress: limit ? Math.min(100, (100 * row.current) / limit) : row.current ? 100 : 0,
        };
    });
    rows.sort(
        (a, b) =>
            Number(!a.spent && !a.planned) - Number(!b.spent && !b.planned) ||
            a.remaining - b.remaining ||
            b.spent - a.spent,
    );
    return {
        planned: planned / scale,
        spent: spent / scale,
        remaining: (planned - spent) / scale,
        percent: planned ? Math.round((100 * spent) / planned) : null,
        uncategorized: uncategorized / scale,
        missingRates: [...missingRates],
        rows,
    };
}

export type PlanRow = ReturnType<typeof buildExpensePlan>['rows'][number];
