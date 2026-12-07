import { TransactionResponse } from '../data-access/home-api.models';
import { safeHexColor } from './home-color.utils';
import { apiDateMonthKey, readApiDateParts } from './home-date.utils';
import { safeText } from './home-formatters';
import { CATEGORY_COLORS } from './home-page.constants';
import {
    groupTransactionAmounts,
    isExpenseOperationTransaction,
    isIncomeOperationTransaction,
} from './home-page.mappers';
import {
    AnalyticsDailyExpenseAmount,
    AnalyticsDailyExpenseCategory,
    AnalyticsDailyExpenses,
    HomeChartDataset,
} from './home-page.models';

export function indexTransactionsByMonth(
    transactions: readonly TransactionResponse[],
): Map<string, TransactionResponse[]> {
    const index = new Map<string, TransactionResponse[]>();
    for (const transaction of transactions) {
        const key = apiDateMonthKey(transaction.date);
        if (!key) continue;
        const month = index.get(key) ?? [];
        month.push(transaction);
        index.set(key, month);
    }
    return index;
}

export function indexCategoryMonthAmounts(
    transactions: readonly TransactionResponse[],
    convert: (transaction: TransactionResponse) => number,
) {
    return groupTransactionAmounts(
        transactions,
        (transaction) => {
            if (
                !isExpenseOperationTransaction(transaction) &&
                !isIncomeOperationTransaction(transaction)
            ) {
                return null;
            }
            const month = apiDateMonthKey(transaction.date);
            return month ? transaction.category.id + ':' + month : null;
        },
        convert,
    );
}

type DailyExpenseAmount = Omit<AnalyticsDailyExpenseAmount, 'unconverted'> & {
    unconverted: Map<string, number>;
};

export function buildAnalyticsDailyExpenses(
    month: Date,
    transactions: readonly TransactionResponse[],
    convert: (transaction: TransactionResponse) => number,
): AnalyticsDailyExpenses {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const dayCount = new Date(year, monthIndex + 1, 0).getDate();
    const days = Array.from({ length: dayCount }, (_, index) => ({
        number: index + 1,
        total: 0,
        unconverted: new Map<string, number>(),
        categories: new Map<string, AnalyticsDailyExpenseCategory & DailyExpenseAmount>(),
    }));
    const monthAmounts: DailyExpenseAmount = { total: 0, unconverted: new Map() };
    const datasets = new Map<string, HomeChartDataset>();

    for (const transaction of transactions) {
        if (!transaction.amount || !isExpenseOperationTransaction(transaction)) continue;

        const date = readApiDateParts(transaction.date);
        if (!date || date.year !== year || date.month !== monthIndex + 1) continue;

        const day = days[date.day - 1];
        const { id, name, color } = transaction.category;
        const category = day.categories.get(id) ?? {
            id,
            name: safeText(name, 'Категория без названия'),
            color: safeHexColor(color, CATEGORY_COLORS[0]),
            total: 0,
            unconverted: new Map<string, number>(),
        };
        day.categories.set(id, category);

        const value = Math.abs(convert(transaction));
        if (Number.isFinite(value)) {
            const dataset = datasets.get(id) ?? {
                label: category.name,
                color: category.color,
                data: Array<number>(dayCount).fill(0),
            };
            dataset.data[date.day - 1] += value;
            datasets.set(id, dataset);
            day.total += value;
            category.total += value;
            monthAmounts.total += value;
        } else {
            const code = transaction.account.currencyCode?.trim().toUpperCase() ?? '';
            const originalAmount = Math.abs(transaction.amount);
            for (const amounts of [day, category, monthAmounts]) {
                amounts.unconverted.set(
                    code,
                    (amounts.unconverted.get(code) ?? 0) + originalAmount,
                );
            }
        }
    }

    return {
        month,
        ...monthAmounts,
        days: days.map((day) => ({
            ...day,
            categories: [...day.categories.values()].sort(
                (left, right) =>
                    right.total - left.total || left.name.localeCompare(right.name, 'ru'),
            ),
        })),
        datasets: [...datasets.values()],
    };
}
