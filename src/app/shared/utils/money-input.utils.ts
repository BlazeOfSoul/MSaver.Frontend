const MONEY_INPUT_FRACTION_DIGITS = 2;
const MONEY_INPUT_ZERO_MASK = '0.00';

export function formatMoneyInputAmount(value: number): string {
    return Number.isFinite(value) && value > 0
        ? value.toFixed(MONEY_INPUT_FRACTION_DIGITS)
        : MONEY_INPUT_ZERO_MASK;
}

export function parseNonnegativeDecimal(value: string | number): number {
    if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : 0;
    const text = value.trim();
    const decimal = /^(?:(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d*)?|[.,]\d+)$/;
    if (!decimal.test(text)) return 0;
    const parsed = Number(text.replace(/[ \u00a0\u202f]/g, '').replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : 0;
}

export function parseMoneyInputAmount(value: string | number): number {
    return roundMoneyInputAmount(parseNonnegativeDecimal(value));
}

export function roundMoneyInputAmount(value: number): number {
    if (!Number.isFinite(value) || value <= 0) {
        return 0;
    }

    const multiplier = 10 ** MONEY_INPUT_FRACTION_DIGITS;

    const cents = Math.round(value * multiplier);
    return Number.isSafeInteger(cents) ? cents / multiplier : 0;
}

export function normalizeMoneyInputText(
    value: string,
    isEditing: boolean,
    currentAmount: number,
): string {
    if (isEditing && currentAmount <= 0 && value.startsWith(MONEY_INPUT_ZERO_MASK)) {
        return value.slice(MONEY_INPUT_ZERO_MASK.length);
    }

    return value;
}

export function appendMoneyInputCurrency(value: string, currencyCode: string): string {
    return currencyCode ? `${value} ${currencyCode}` : value;
}
