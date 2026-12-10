import { TransferDraft } from '../../home-page.models';
import { calculateTransferReceiveAmount } from '../../home-amount.utils';

export { calculateTransferReceiveAmount } from '../../home-amount.utils';
import {
    formatMoneyInputAmount,
    normalizeMoneyInputText,
    parseMoneyInputAmount,
    parseNonnegativeDecimal,
    roundMoneyInputAmount,
} from '../../../../../shared/utils/money-input.utils';

const RATE_FRACTION_DIGITS = 3;
const INVERTED_RATE_FRACTION_DIGITS = 6;

export interface CanSubmitAccountTransferOptions {
    accountOptionCount: number;
    draft: TransferDraft;
    usesDifferentCurrencies: boolean;
    rateLoading: boolean;
    saving: boolean;
}

export function formatTransferMoneyAmount(value: number): string {
    return formatMoneyInputAmount(value);
}

export function parseTransferMoneyAmount(value: string | number): number {
    return parseMoneyInputAmount(value);
}

export function normalizeTransferMoneyInputText(
    value: string,
    isEditing: boolean,
    currentAmount: number,
): string {
    return normalizeMoneyInputText(value, isEditing, currentAmount);
}

export function parseTransferRateInput(value: string | number): number {
    const rounded = roundTo(parseNonnegativeDecimal(value), RATE_FRACTION_DIGITS);

    return Number.isFinite(rounded) ? rounded : 0;
}

function formatTransferRate(value: number, minimumFractionDigits: number): string {
    return Number.isFinite(value)
        ? value.toLocaleString('ru-RU', {
              minimumFractionDigits,
              maximumFractionDigits: RATE_FRACTION_DIGITS,
          })
        : '';
}

export function displayTransferRate(
    rate: number | null,
    inverted: boolean,
    minimumFractionDigits = 0,
): string {
    if (!rate || rate <= 0) {
        return '';
    }

    return formatTransferRate(inverted ? 1 / rate : rate, minimumFractionDigits);
}

export function toTransferDraftRate(
    displayRate: string | number,
    isBankRateInverted: boolean,
): number | null {
    const parsed = parseTransferRateInput(displayRate);

    if (parsed <= 0) {
        return null;
    }

    const rate = isBankRateInverted ? roundTo(1 / parsed, INVERTED_RATE_FRACTION_DIGITS) : parsed;

    return rate > 0 ? rate : null;
}

export function transferReceiveRate(usesDifferentCurrencies: boolean, rate: number | null): number {
    return usesDifferentCurrencies ? (rate ?? 0) : 1;
}

export function calculateTransferWithdrawAmount(
    receiveAmount: number,
    receiveRate: number,
): number {
    if (!receiveAmount || receiveAmount <= 0 || receiveRate <= 0) {
        return 0;
    }

    return roundMoneyInputAmount(receiveAmount / receiveRate);
}

export function canSubmitAccountTransfer(options: CanSubmitAccountTransferOptions): boolean {
    const { accountOptionCount, draft, usesDifferentCurrencies, rateLoading, saving } = options;
    const hasRequiredRate =
        !usesDifferentCurrencies || (!!draft.rate && draft.rate > 0 && !rateLoading);

    return (
        accountOptionCount > 1 &&
        calculateTransferReceiveAmount(draft.amount, transferReceiveRate(usesDifferentCurrencies, draft.rate)) > 0 &&
        draft.fromAccountId !== draft.toAccountId &&
        hasRequiredRate &&
        !saving
    );
}

function roundTo(value: number, fractionDigits: number): number {
    const multiplier = 10 ** fractionDigits;

    return Math.round(value * multiplier) / multiplier;
}
