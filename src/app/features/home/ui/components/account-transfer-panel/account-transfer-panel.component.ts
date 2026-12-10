import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    input,
    linkedSignal,
    output,
    signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Button } from '../../../../../shared/ui/button/button';
import { InputComponent } from '../../../../../shared/ui/input/input';
import { MsSelectOption, SelectComponent } from '../../../../../shared/ui/select/select';
import { AccountBalanceItem, TransferDraft, TransferRateDraft } from '../../home-page.models';
import {
    calculateTransferReceiveAmount,
    calculateTransferWithdrawAmount,
    canSubmitAccountTransfer,
    displayTransferRate,
    formatTransferMoneyAmount,
    normalizeTransferMoneyInputText,
    parseTransferMoneyAmount,
    toTransferDraftRate,
    transferReceiveRate,
} from './account-transfer-panel.helpers';

@Component({
    selector: 'ms-account-transfer-panel',
    standalone: true,
    imports: [FormsModule, NgTemplateOutlet, Button, InputComponent, SelectComponent],
    templateUrl: './account-transfer-panel.component.html',
    styleUrls: [
        './account-transfer-panel.component.css',
        './account-transfer-panel.details.css',
        './account-transfer-panel.part-2.css',
        './account-transfer-panel.equation.css',
        './account-transfer-panel.route.css',
        './account-transfer-panel.rate-input.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountTransferPanelComponent {
    allAccounts = input.required<ReadonlyArray<AccountBalanceItem>>();
    transferDraft = input.required<TransferDraft>();
    accountOptions = input.required<ReadonlyArray<MsSelectOption>>();
    transferRateError = input<string>('');
    rateLoading = input(false);
    saving = input(false);

    transferDraftChange = output<TransferDraft>();
    transferRateChange = output<TransferRateDraft>();
    submitTransfer = output<void>();

    readonly transferAmountText = signal('0.00');
    readonly transferReceiveAmountText = signal('0.00');
    readonly swapReversed = signal(false);
    private readonly transferAmountEditing = signal(false);
    private readonly transferReceiveAmountEditing = signal(false);
    private readonly transferRateText = linkedSignal({
        source: this.transferDraft,
        computation: (draft, previous): string | null =>
            previous?.source.fromAccountId === draft.fromAccountId &&
            previous.source.toAccountId === draft.toAccountId &&
            draft.rateIsInverted !== undefined
                ? previous.value
                : null,
    });

    readonly fromAccount = computed(() =>
        this.allAccounts().find((account) => account.id === this.transferDraft().fromAccountId),
    );
    readonly toAccount = computed(() =>
        this.allAccounts().find((account) => account.id === this.transferDraft().toAccountId),
    );
    private readonly balanceNumber = new Intl.NumberFormat('ru-RU', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    private readonly projectionAvailable = computed(() => {
        const from = this.fromAccount();
        const to = this.toAccount();
        const { amount, rate } = this.transferDraft();
        return (
            !!from &&
            !!to &&
            from.id !== to.id &&
            Number.isFinite(amount) &&
            amount >= 0 &&
            !this.invalidCredit() &&
            (!this.usesDifferentCurrencies() ||
                (rate !== null &&
                    Number.isFinite(rate) &&
                    rate > 0 &&
                    !this.rateLoading() &&
                    !this.transferRateError()))
        );
    });
    readonly invalidCredit = computed(() => {
        const { amount, rate } = this.transferDraft();
        return this.usesDifferentCurrencies() && amount > 0 && rate !== null && rate > 0 &&
            !this.rateLoading() && !this.transferRateError() && this.calculateReceiveAmount(amount) === 0;
    });
    readonly fromBalance = computed(() =>
        this.balancePreview(this.fromAccount(), -this.transferDraft().amount),
    );
    readonly toBalance = computed(() =>
        this.balancePreview(
            this.toAccount(),
            this.calculateReceiveAmount(this.transferDraft().amount),
        ),
    );

    private balancePreview(account: AccountBalanceItem | undefined, change: number) {
        if (!account) return null;
        const before = account.currentBalance;
        if (typeof before !== 'number' || !Number.isFinite(before))
            return { before: '—', after: null };
        const after =
            this.projectionAvailable() && Number.isFinite(change)
                ? (Math.round(before * 100) + Math.round(change * 100)) / 100
                : null;
        const display = (amount: number) =>
            `${this.balanceNumber.format(amount)} ${account.currencyCode}`;
        return { before: display(before), after: after === null ? null : display(after) };
    }

    selectTransferAccount(side: 'fromAccountId' | 'toAccountId', accountId: string): void {
        const draft = this.transferDraft();
        const other = side === 'fromAccountId' ? 'toAccountId' : 'fromAccountId';
        if (accountId === draft[other]) {
            this.swapTransferAccounts();
        } else {
            if (accountId !== draft[side]) this.swapReversed.set(false);
            this.transferDraftChange.emit({ ...draft, [side]: accountId });
        }
    }

    swapTransferAccounts(): void {
        const draft = this.transferDraft();
        this.swapReversed.update((reversed) => !reversed);
        this.transferDraftChange.emit({
            ...draft,
            fromAccountId: draft.toAccountId,
            toAccountId: draft.fromAccountId,
            amount: this.calculateReceiveAmount(draft.amount),
        });
    }
    readonly usesDifferentCurrencies = computed(
        () =>
            !!this.fromAccount() &&
            !!this.toAccount() &&
            this.fromAccount()?.currencyCode !== this.toAccount()?.currencyCode,
    );
    readonly canSubmitTransfer = computed(() => {
        const draft = this.transferDraft();

        return canSubmitAccountTransfer({
            accountOptionCount: this.accountOptions().length,
            draft,
            usesDifferentCurrencies: this.usesDifferentCurrencies(),
            rateLoading: this.rateLoading(),
            saving: this.saving(),
        });
    });
    private readonly isBankRateInverted = computed(() => {
        const { rate, rateIsInverted } = this.transferDraft();
        return rateIsInverted ?? (!!rate && rate > 0 && rate < 1);
    });
    readonly bankRateCurrencies = computed(() => {
        const from = this.fromAccount()?.currencyCode ?? '';
        const to = this.toAccount()?.currencyCode ?? '';

        return this.isBankRateInverted() ? { base: to, quote: from } : { base: from, quote: to };
    });
    readonly transferRateInvalid = computed(
        () => !!this.transferRateText() && this.transferDraft().rate === null,
    );

    constructor() {
        effect(() => {
            const amount = this.transferDraft().amount;

            if (!this.transferAmountEditing()) {
                this.transferAmountText.set(this.formatMoneyAmount(amount));
            }

            if (!this.transferReceiveAmountEditing()) {
                this.transferReceiveAmountText.set(
                    this.formatMoneyAmount(this.calculateReceiveAmount(amount)),
                );
            }
        });
    }

    formatMoneyAmount(value: number): string {
        return formatTransferMoneyAmount(value);
    }

    parseMoneyAmount(value: string | number): number {
        return parseTransferMoneyAmount(value);
    }

    onTransferAmountFocus(): void {
        this.transferAmountEditing.set(true);

        if (this.transferDraft().amount <= 0 && this.transferAmountText() === '0.00') {
            this.transferAmountText.set('');
        }
    }

    onTransferAmountInput(value: string | number): void {
        const nextText = this.normalizeTransferAmountInputText(`${value ?? ''}`);
        const amount = this.parseMoneyAmount(nextText);

        this.transferAmountText.set(nextText);
        if (!this.transferReceiveAmountEditing()) {
            this.transferReceiveAmountText.set(
                this.formatMoneyAmount(this.calculateReceiveAmount(amount)),
            );
        }
        this.transferDraftChange.emit({
            ...this.transferDraft(),
            amount,
        });
    }

    onTransferAmountBlur(): void {
        this.transferAmountEditing.set(false);
        this.transferAmountText.set(
            this.formatMoneyAmount(this.parseMoneyAmount(this.transferAmountText())),
        );
    }

    onTransferReceiveAmountFocus(): void {
        this.transferReceiveAmountEditing.set(true);

        if (
            this.calculateReceiveAmount(this.transferDraft().amount) <= 0 &&
            this.transferReceiveAmountText() === '0.00'
        ) {
            this.transferReceiveAmountText.set('');
        }
    }

    onTransferReceiveAmountInput(value: string | number): void {
        const nextText = this.normalizeTransferReceiveAmountInputText(`${value ?? ''}`);
        const receiveAmount = this.parseMoneyAmount(nextText);
        const withdrawAmount = this.calculateWithdrawAmount(receiveAmount);

        this.transferReceiveAmountText.set(nextText);
        if (!this.transferAmountEditing()) {
            this.transferAmountText.set(this.formatMoneyAmount(withdrawAmount));
        }
        this.transferDraftChange.emit({
            ...this.transferDraft(),
            amount: withdrawAmount,
        });
    }

    onTransferReceiveAmountBlur(): void {
        this.transferReceiveAmountEditing.set(false);
        this.transferReceiveAmountText.set(
            this.formatMoneyAmount(this.parseMoneyAmount(this.transferReceiveAmountText())),
        );
    }

    displayTransferRate(): string {
        return (
            this.transferRateText() ??
            displayTransferRate(this.transferDraft().rate, this.isBankRateInverted(), 2)
        );
    }

    onTransferRateInput(value: string): void {
        const rateIsInverted = this.isBankRateInverted();
        this.transferRateText.set(value);
        this.transferRateChange.emit({
            rate: toTransferDraftRate(value, rateIsInverted),
            rateIsInverted,
        });
    }

    onTransferRateBlur(): void {
        if (!this.transferRateInvalid()) {
            this.transferRateText.set(null);
        }
    }

    private normalizeTransferAmountInputText(value: string): string {
        return normalizeTransferMoneyInputText(
            value,
            this.transferAmountEditing(),
            this.transferDraft().amount,
        );
    }

    private normalizeTransferReceiveAmountInputText(value: string): string {
        return normalizeTransferMoneyInputText(
            value,
            this.transferReceiveAmountEditing(),
            this.calculateReceiveAmount(this.transferDraft().amount),
        );
    }

    private calculateReceiveAmount(withdrawAmount: number): number {
        return calculateTransferReceiveAmount(withdrawAmount, this.transferReceiveRate());
    }

    private calculateWithdrawAmount(receiveAmount: number): number {
        return calculateTransferWithdrawAmount(receiveAmount, this.transferReceiveRate());
    }

    private transferReceiveRate(): number {
        return transferReceiveRate(this.usesDifferentCurrencies(), this.transferDraft().rate);
    }

}
