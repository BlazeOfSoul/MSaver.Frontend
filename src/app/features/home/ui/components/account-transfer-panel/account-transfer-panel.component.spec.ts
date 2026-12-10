import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AccountBalanceItem, TransferDraft } from '../../home-page.models';
import { AccountTransferPanelComponent } from './account-transfer-panel.component';

function account(overrides: Partial<AccountBalanceItem>): AccountBalanceItem {
    return {
        id: 'account-id',
        name: 'Основной счёт',
        currencyCode: 'BYN',
        currencyLabel: 'Белорусский рубль',
        balanceLabel: '100,00 Br',
        balanceValue: 100,
        currentBalance: 100,
        monthChangeLabel: '+0,00 Br',
        monthChangeValue: 0,
        color: '#23c78b',
        isPrimary: true,
        ...overrides,
    };
}

const transferDraft: TransferDraft = {
    fromAccountId: 'account-id',
    toAccountId: 'second-account',
    amount: 0,
    rate: null,
    description: '',
};

describe('AccountTransferPanelComponent', () => {
    let fixture: ComponentFixture<AccountTransferPanelComponent>;
    let component: AccountTransferPanelComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AccountTransferPanelComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(AccountTransferPanelComponent);
        component = fixture.componentInstance;

        fixture.componentRef.setInput('allAccounts', []);
        fixture.componentRef.setInput('transferDraft', transferDraft);
        fixture.componentRef.setInput('accountOptions', [
            { value: 'account-id', label: 'Основной счёт' },
            { value: 'second-account', label: 'Резерв' },
        ]);
        fixture.componentRef.setInput('transferRateError', '');
        fixture.componentRef.setInput('rateLoading', false);
        fixture.componentRef.setInput('saving', false);
    });

    it('keeps transfer amount text while editing and formats it only after blur', () => {
        const draftSpy = vi.fn();
        component.transferDraftChange.subscribe(draftSpy);
        fixture.detectChanges();

        component.onTransferAmountFocus();
        component.onTransferAmountInput('25,');

        expect(component.transferAmountText()).toBe('25,');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...transferDraft,
            amount: 25,
        });

        component.onTransferAmountInput('25,7');

        expect(component.transferAmountText()).toBe('25,7');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...transferDraft,
            amount: 25.7,
        });

        component.onTransferAmountBlur();

        expect(component.transferAmountText()).toBe('25.70');
    });

    it('blocks submission of pasted amount text with a numeric prefix on either side', () => {
        fixture.componentRef.setInput('allAccounts', [account({}), account({ id: 'second-account' })]);
        component.transferDraftChange.subscribe(draft => fixture.componentRef.setInput('transferDraft', draft));
        for (const edit of [component.onTransferAmountInput, component.onTransferReceiveAmountInput]) {
            fixture.componentRef.setInput('transferDraft', { ...transferDraft, amount: 25 });
            expect(component.canSubmitTransfer()).toBe(true);
            edit.call(component, '12abc');
            expect(component.transferDraft().amount).toBe(0);
            expect(component.canSubmitTransfer()).toBe(false);
        }
    });

    it('removes the initial zero mask when transfer typing starts before the input visually clears', () => {
        const draftSpy = vi.fn();
        component.transferDraftChange.subscribe(draftSpy);
        fixture.detectChanges();

        component.onTransferAmountFocus();
        component.onTransferAmountInput('0.0012,5');

        expect(component.transferAmountText()).toBe('12,5');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...transferDraft,
            amount: 12.5,
        });
    });

    async function syncView(): Promise<void> {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    }

    it('projects from live balances without changing accounts, including inverted rates and rounded posting amounts', async () => {
        const balances = Object.freeze([
            Object.freeze(account({ currentBalance: 110.12, balanceValue: 98 })),
            Object.freeze(
                account({ id: 'second-account', currencyCode: 'USD', currentBalance: -5.23 }),
            ),
        ]);
        fixture.componentRef.setInput('allAccounts', balances);
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: 29.99,
            rate: 0.3125,
            rateIsInverted: true,
        });

        await syncView();
        const host = fixture.nativeElement as HTMLElement;
        const amount = (selector: string) => host.querySelector(selector)?.textContent?.trim();
        expect(amount('[data-balance-side="from"] [data-balance-before]')).toBe('110,12 BYN');
        expect(amount('[data-balance-side="from"] [data-balance-after]')).toBe('80,13 BYN');
        expect(amount('[data-balance-side="to"] [data-balance-before]')).toBe('-5,23 USD');
        expect(amount('[data-balance-side="to"] [data-balance-after]')).toBe('4,14 USD');
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            fromAccountId: 'second-account',
            toAccountId: 'account-id',
            amount: 9.37,
            rate: 3.2,
        });
        await syncView();
        expect(amount('[data-balance-side="from"] [data-balance-after]')).toBe('-14,60 USD');
        expect(amount('[data-balance-side="to"] [data-balance-after]')).toBe('140,10 BYN');
        expect(balances.map((a) => a.currentBalance)).toEqual([110.12, -5.23]);
    });

    it('continues showing current balances while an exchange rate is missing, loading or invalid', () => {
        fixture.componentRef.setInput('allAccounts', [
            account({}),
            account({ id: 'second-account', currencyCode: 'USD', currentBalance: 0 }),
        ]);
        fixture.componentRef.setInput('transferDraft', { ...transferDraft, amount: 14.51 });
        expect(component.fromBalance()).toEqual({ before: '100,00 BYN', after: null });
        expect(component.toBalance()).toEqual({ before: '0,00 USD', after: null });
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: 14.51,
            rate: 0.3125,
        });
        fixture.componentRef.setInput('rateLoading', true);
        expect(component.toBalance()?.after).toBeNull();
        fixture.componentRef.setInput('rateLoading', false);
        fixture.componentRef.setInput('transferRateError', 'Не удалось получить курс');
        expect(component.toBalance()?.after).toBeNull();
        fixture.componentRef.setInput('allAccounts', [
            account({}),
            account({ id: 'second-account', currentBalance: 0 }),
        ]);
        expect(component.fromBalance()?.after).toBe('85,49 BYN');
        expect(component.toBalance()?.after).toBe('14,51 BYN');
    });

    async function enterRate(
        input: HTMLInputElement,
        value: string,
        caret = value.length,
    ): Promise<void> {
        input.value = value;
        input.setSelectionRange(caret, caret);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await syncView();
    }

    function connectRateDraft(initial: TransferDraft): void {
        let draft = initial;
        fixture.componentRef.setInput('transferDraft', draft);
        component.transferRateChange.subscribe((rate) => {
            draft = { ...draft, ...rate };
            fixture.componentRef.setInput('transferDraft', draft);
        });
    }

    it('keeps the typed text and caret while recalculating the amount and formats the rate on blur', async () => {
        fixture.componentRef.setInput('allAccounts', [
            account({}),
            account({ id: 'second-account', name: 'Таиланд', currencyCode: 'THB' }),
        ]);
        connectRateDraft({ ...transferDraft, amount: 100, rate: 10.755 });
        await syncView();

        const host = fixture.nativeElement as HTMLElement;
        const rateInput = host.querySelector<HTMLInputElement>('input#account-transfer-rate')!;
        const receiveInput = host.querySelector<HTMLInputElement>('.exchange-leg--in input')!;
        expect(rateInput.labels?.[0]?.textContent).toContain('Курс обмена');
        expect(rateInput.value).toBe('10,755');

        rateInput.focus();
        await enterRate(rateInput, '10,55', 3);
        expect(rateInput.value).toBe('10,55');
        expect(rateInput.selectionStart).toBe(3);
        await enterRate(rateInput, '10,');
        expect(rateInput.value).toBe('10,');
        expect(receiveInput.value).toBe('1000,00');

        await enterRate(rateInput, '10.7568');
        expect(rateInput.value).toBe('10.7568');
        expect(component.transferDraft().rate).toBe(10.757);
        rateInput.dispatchEvent(new FocusEvent('blur'));
        await syncView();
        expect(rateInput.value).toBe('10,757');

        await enterRate(rateInput, '10.');
        rateInput.dispatchEvent(new FocusEvent('blur'));
        await syncView();
        expect(rateInput.value).toBe('10,00');
    });

    it('preserves the inverted rate direction after clearing and when the displayed rate drops below one', async () => {
        fixture.componentRef.setInput('allAccounts', [
            account({ id: 'account-id', name: 'BYN account', currencyCode: 'BYN' }),
            account({
                id: 'second-account',
                name: 'USD account',
                currencyCode: 'USD',
                currencyLabel: 'Доллар США',
                balanceLabel: '100,00 $',
                color: '#67a6c1',
                isPrimary: false,
            }),
        ]);
        connectRateDraft({ ...transferDraft, amount: 100, rate: 0.37 });
        await syncView();

        const host = fixture.nativeElement as HTMLElement;
        const rateLabel = host.querySelector('.transfer-rate__equation');
        const rateInput = host.querySelector<HTMLInputElement>('input#account-transfer-rate')!;
        const receiveInput = host.querySelector<HTMLInputElement>('.exchange-leg--in input')!;

        expect(rateLabel?.textContent).toMatch(/1 USD\s*=.*BYN/s);
        expect(rateInput.value).toBe('2,703');

        await enterRate(rateInput, '');
        expect(rateInput.value).toBe('');
        expect(rateLabel?.textContent).toMatch(/1 USD\s*=.*BYN/s);
        expect(component.canSubmitTransfer()).toBe(false);

        await enterRate(rateInput, '2.5');
        expect(component.transferDraft().rate).toBe(0.4);
        expect(receiveInput.value).toBe('40,00');

        await enterRate(rateInput, '0,5');
        rateInput.dispatchEvent(new FocusEvent('blur'));
        await syncView();
        expect(rateLabel?.textContent).toMatch(/1 USD\s*=.*BYN/s);
        expect(rateInput.value).toBe('0,50');
        expect(component.transferDraft().rate).toBe(2);
        expect(receiveInput.value).toBe('200,00');
    });

    it('renders transfer as a clear withdraw to deposit flow when the rate is visible', () => {
        fixture.componentRef.setInput('allAccounts', [
            account({ id: 'account-id', name: 'BYN account', currencyCode: 'BYN' }),
            account({
                id: 'second-account',
                name: 'USD account',
                currencyCode: 'USD',
                currencyLabel: 'US dollar',
                balanceLabel: '100,00 $',
                color: '#67a6c1',
                isPrimary: false,
            }),
        ]);
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: 100,
            rate: 0.37,
        });

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('.exchange-leg--out input')?.getAttribute('inputmode')).toBe(
            'decimal',
        );
        expect(host.querySelector('.exchange-leg--in input')?.getAttribute('inputmode')).toBe(
            'decimal',
        );
        expect(host.querySelector('button[aria-label="Поменять счета местами"]')).not.toBeNull();
        expect(host.querySelector('.transfer-description label')?.textContent).toContain(
            'Комментарий',
        );
        expect(host.querySelector('.transfer-rate__label')?.textContent).toContain('Курс обмена');
        expect(host.querySelectorAll('[data-balance-side]')).toHaveLength(2);
    });

    it('recalculates the withdrawal amount when the deposit amount is typed', () => {
        const draftSpy = vi.fn();
        component.transferDraftChange.subscribe(draftSpy);
        fixture.componentRef.setInput('allAccounts', [
            account({ id: 'account-id', name: 'BYN account', currencyCode: 'BYN' }),
            account({
                id: 'second-account',
                name: 'USD account',
                currencyCode: 'USD',
                currencyLabel: 'US dollar',
                balanceLabel: '100,00 $',
                color: '#67a6c1',
                isPrimary: false,
            }),
        ]);
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: 100,
            rate: 0.37,
        });
        fixture.detectChanges();

        component.onTransferReceiveAmountFocus();
        component.onTransferReceiveAmountInput('50');

        expect(component.transferReceiveAmountText()).toBe('50');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...transferDraft,
            amount: 135.14,
            rate: 0.37,
        });
    });

    it('requires a positive rate before submitting a transfer between different currencies', () => {
        fixture.componentRef.setInput('allAccounts', [
            account({ id: 'account-id', name: 'BYN account', currencyCode: 'BYN' }),
            account({
                id: 'second-account',
                name: 'USD account',
                currencyCode: 'USD',
                currencyLabel: 'US dollar',
                balanceLabel: '100,00 $',
                color: '#67a6c1',
                isPrimary: false,
            }),
        ]);
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: 100,
            rate: null,
        });
        fixture.detectChanges();

        expect(component.canSubmitTransfer()).toBe(false);
    });

    it('requires a nonzero posted credit for the entered exchange rate', () => {
        fixture.componentRef.setInput('allAccounts', [account({}), account({ id: 'second-account', currencyCode: 'USD' })]);
        fixture.componentRef.setInput('transferDraft', { ...transferDraft, amount: .01, rate: .1 });
        fixture.detectChanges();
        expect(component.canSubmitTransfer()).toBe(false);
        expect(component.toBalance()?.after).toBeNull();
        expect(fixture.nativeElement.textContent).toContain('зачисление должно быть');
    });

    it('requires a positive amount before submitting a transfer', () => {
        fixture.componentRef.setInput('allAccounts', [
            account({ id: 'account-id', name: 'Main account', currencyCode: 'BYN' }),
            account({
                id: 'second-account',
                name: 'Reserve account',
                currencyCode: 'BYN',
                currencyLabel: 'Belarusian ruble',
                balanceLabel: '100,00 Br',
                color: '#67a6c1',
                isPrimary: false,
            }),
        ]);
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: -100,
            rate: null,
        });
        fixture.detectChanges();

        expect(component.canSubmitTransfer()).toBe(false);
    });

    it('blocks transfer submit while a different-currency rate is loading', () => {
        fixture.componentRef.setInput('allAccounts', [
            account({ id: 'account-id', name: 'BYN account', currencyCode: 'BYN' }),
            account({
                id: 'second-account',
                name: 'USD account',
                currencyCode: 'USD',
                currencyLabel: 'US dollar',
                balanceLabel: '100,00 $',
                color: '#67a6c1',
                isPrimary: false,
            }),
        ]);
        fixture.componentRef.setInput('transferDraft', {
            ...transferDraft,
            amount: 100,
            rate: 3.25,
        });
        fixture.componentRef.setInput('rateLoading', true);
        fixture.detectChanges();

        expect(component.canSubmitTransfer()).toBe(false);
    });

    it('keeps the empty transfer state in separate responsive icon and copy blocks', () => {
        fixture.componentRef.setInput('accountOptions', [
            { value: 'account-id', label: 'Основной счёт' },
        ]);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const emptyState = host.querySelector<HTMLElement>('.accounts-empty');
        const iconBadge = emptyState?.querySelector<HTMLElement>('.accounts-empty__icon');
        const copy = emptyState?.querySelector<HTMLElement>('.accounts-empty__copy');

        expect(emptyState).not.toBeNull();
        expect(iconBadge?.querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe(
            'swap_horiz',
        );
        expect(copy?.querySelector('strong')?.textContent?.trim()).toBe(
            'Переводы появятся после второго счёта',
        );
        expect(getComputedStyle(emptyState!).display).toBe('grid');
        expect(getComputedStyle(emptyState!).maxWidth).toBe('100%');
        expect(getComputedStyle(copy!).minWidth).toBe('0px');
        expect(getComputedStyle(copy!.querySelector('strong')!).overflowWrap).toBe('anywhere');
    });
});
