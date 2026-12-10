import {
    AccountResponse,
    CategoryResponse,
    CategoryType,
    MonthBalanceResponse,
    TagDetailsResponse,
    TransactionResponse,
} from '../data-access/home-api.models';
import {
    AccountBalanceItem,
    CategoryBreakdownItem,
    TagGroupItem,
    TransactionItem,
} from './home-page.models';
import { ACCOUNT_COLORS, CATEGORY_COLORS } from './home-page.constants';
import { safeHexColor } from './home-color.utils';
import { apiDateTimestamp } from './home-date.utils';
import {
    formatDate,
    formatDateTime,
    formatMoney,
    formatSignedMoney,
    resolveCurrencyLabel,
    safeText,
} from './home-formatters';
import { isDebtCategoryName } from './home-debt.utils';

export function mapAccount(
    account: AccountResponse,
    index: number,
    balance?: MonthBalanceResponse,
    options: { useCurrentBalanceFallback?: boolean; transferBalances?: ReadonlyMap<string, number> | null } = {},
): AccountBalanceItem {
    const useCurrentBalanceFallback = options.useCurrentBalanceFallback ?? true;
    const hasBalance = !!balance;
    const balanceValue =
        balance?.closingBalance ?? (useCurrentBalanceFallback ? account.currentBalance : 0);
    const monthChangeValue = balance?.monthChange ?? 0;
    const currencyCode = safeText(account.currencyCode, '');
    const canShowBalance = hasBalance || useCurrentBalanceFallback;

    return {
        id: account.id,
        name: safeText(account.name, 'Счёт без названия'),
        currencyCode,
        currencyLabel: resolveCurrencyLabel(currencyCode),
        balanceValue,
        currentBalance: options.transferBalances === undefined
            ? account.currentBalance
            : options.transferBalances?.get(account.id),
        balanceLabel: canShowBalance ? formatMoney(balanceValue, currencyCode) : '...',
        monthChangeValue,
        monthChangeLabel: canShowBalance
            ? formatSignedMoney(monthChangeValue, currencyCode)
            : '...',
        color: safeHexColor(account.color, ACCOUNT_COLORS[index % ACCOUNT_COLORS.length]),
        isPrimary: !!account.isPrimary,
    };
}

export function mapTransaction(transaction: TransactionResponse): TransactionItem {
    const categoryType = transaction.category.type ?? null;
    const tone = resolveTransactionTone(transaction.amount, categoryType);
    const amount = Math.abs(transaction.amount);
    const categoryName = safeText(transaction.category.name, 'Категория без названия');
    const accountName = safeText(transaction.account.name, 'Счёт без названия');
    const description = safeText(transaction.description, '');

    return {
        id: transaction.id,
        title: categoryName,
        category: categoryName,
        categoryId: transaction.category.id,
        categoryType,
        categoryColor: safeHexColor(transaction.category.color, CATEGORY_COLORS[0]),
        accountId: transaction.account.id,
        accountName,
        date: formatDate(transaction.date),
        dateValue: transaction.date,
        dateTimeLabel: formatDateTime(transaction.date),
        timestamp: apiDateTimestamp(transaction.date),
        description,
        amountValue: amount,
        amountLabel: `${tone === 'income' ? '+' : '-'}${formatMoney(
            amount,
            transaction.account.currencyCode,
        )}`,
        tone,
    };
}

export function mapCategories(
    categories: ReadonlyArray<CategoryResponse>,
    transactions: ReadonlyArray<TransactionResponse>,
    type: 'income' | 'expense',
    currencyCode = 'BYN',
    readAmount: (transaction: TransactionResponse) => number = (transaction) =>
        Math.abs(transaction.amount),
    options: { includeDebtCategories?: boolean } = {},
): CategoryBreakdownItem[] {
    const categoryType = type === 'income' ? 'Credit' : 'Debit';
    const includeDebtCategories = options.includeDebtCategories ?? true;
    const visibleCategories = categories.filter(
        (category) =>
            category.type === categoryType &&
            (includeDebtCategories || !isDebtCategoryName(category.name)),
    );
    const amounts = groupTransactionAmounts(
        transactions,
        (transaction) => transaction.category.id,
        readAmount,
    );
    const max = Math.max(
        1,
        ...visibleCategories.map((category) => amounts.get(category.id)?.total ?? 0),
    );

    return visibleCategories.map((category) => {
        const categoryAmounts = amounts.get(category.id);
        const amountValue = categoryAmounts?.total ?? 0;
        const unconvertedLabel = formatUnconvertedAmounts(categoryAmounts);
        const convertedLabel = formatMoney(amountValue, currencyCode);
        const progress = Math.round((amountValue / max) * 100);

        return {
            id: category.id,
            name: safeText(category.name, 'Категория без названия'),
            amount: unconvertedLabel
                ? (amountValue ? `${convertedLabel} · ` : '') + unconvertedLabel
                : convertedLabel,
            amountValue,
            progress,
            color: safeHexColor(category.color, CATEGORY_COLORS[0]),
            type,
            tone: type === 'income' ? 'good' : resolveExpenseTone(progress),
            isSystem: !!category.isSystem,
        };
    });
}

interface TransactionAmounts {
    total: number;
    unconverted: Map<string, number>;
}

export function groupTransactionAmounts<Key>(
    transactions: ReadonlyArray<TransactionResponse>,
    groupBy: (transaction: TransactionResponse) => Key | null,
    convert: (transaction: TransactionResponse) => number,
): Map<Key, TransactionAmounts> {
    const groups = new Map<Key, TransactionAmounts>();
    for (const transaction of transactions) {
        const key = groupBy(transaction);
        if (key === null) continue;

        const group = groups.get(key) ?? { total: 0, unconverted: new Map<string, number>() };
        const amount = convert(transaction);
        if (Number.isFinite(amount)) {
            group.total += Math.abs(amount);
        } else {
            const currency = transaction.account.currencyCode;
            group.unconverted.set(
                currency,
                (group.unconverted.get(currency) ?? 0) + Math.abs(transaction.amount),
            );
        }
        groups.set(key, group);
    }

    return groups;
}

export function formatUnconvertedAmounts(amounts: TransactionAmounts | undefined): string {
    if (!amounts?.unconverted.size) return '';

    const values = [...amounts.unconverted].map(([currency, value]) =>
        formatMoney(value, currency),
    );
    return `Без курса · ${values.join(' + ')}`;
}

export function mapTags(tags: ReadonlyArray<TagDetailsResponse>): TagGroupItem[] {
    return tags
        .filter((tag) => !tag.isDeleted)
        .map((tag, index) => ({
            id: tag.id,
            name: safeText(tag.name, 'Тег без названия'),
            color: safeHexColor(tag.color, CATEGORY_COLORS[index % CATEGORY_COLORS.length]),
            categories: tag.categories
                .filter((category) => !category.isDeleted)
                .map((category) => ({
                    id: category.id,
                    name: safeText(category.name, 'Категория без названия'),
                    color: safeHexColor(category.color, CATEGORY_COLORS[0]),
                    type: isExpenseCategory(category.type) ? 'expense' : 'income',
                })),
        }));
}

export function categoryTotals(
    transactions: ReadonlyArray<TransactionResponse>,
    readAmount: (transaction: TransactionResponse) => number = (transaction) =>
        Math.abs(transaction.amount),
): Map<string, number> {
    const totals = new Map<string, number>();

    transactions.forEach((transaction) => {
        const amount = readAmount(transaction);
        if (!Number.isFinite(amount)) return;
        const current = totals.get(transaction.category.id) ?? 0;
        totals.set(transaction.category.id, current + amount);
    });

    return totals;
}

export function isExpenseCategory(type: CategoryType | null | undefined): boolean {
    return type === 'Debit' || type === 'TransferExpense';
}

export function isTransferCategory(type: CategoryType | null | undefined): boolean {
    return type === 'TransferIncome' || type === 'TransferExpense';
}

export function isExpenseTransaction(transaction: {
    amount: number;
    category: { type: CategoryType | null | undefined };
}): boolean {
    if (transaction.amount < 0) {
        return true;
    }

    if (transaction.amount > 0) {
        return false;
    }

    return isExpenseCategory(transaction.category.type);
}

export function isOperationTransaction(transaction: {
    category: {
        name?: string | null | undefined;
        type: CategoryType | null | undefined;
    };
}): boolean {
    return (
        !isTransferCategory(transaction.category.type) &&
        !isDebtCategoryName(transaction.category.name)
    );
}

export function isIncomeOperationTransaction(transaction: {
    amount: number;
    category: {
        name?: string | null | undefined;
        type: CategoryType | null | undefined;
    };
}): boolean {
    return isOperationTransaction(transaction) && !isExpenseTransaction(transaction);
}

export function isExpenseOperationTransaction(transaction: {
    amount: number;
    category: {
        name?: string | null | undefined;
        type: CategoryType | null | undefined;
    };
}): boolean {
    return isOperationTransaction(transaction) && isExpenseTransaction(transaction);
}

function resolveTransactionTone(
    amount: number,
    categoryType: CategoryType | null | undefined,
): 'income' | 'expense' {
    return isExpenseTransaction({ amount, category: { type: categoryType } })
        ? 'expense'
        : 'income';
}

function resolveExpenseTone(progress: number): 'warning' | 'danger' {
    return progress >= 75 ? 'danger' : 'warning';
}
