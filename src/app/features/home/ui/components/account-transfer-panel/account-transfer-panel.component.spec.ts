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
        const receiveInput = host.querySelector<HTMLInputElement>(
            '.transfer-amount-card--deposit input',
        )!;
        expect(rateInput.labels?.[0]?.textContent).toContain('BYN → THB');
        expect(rateInput.value).toBe('10,755');

        rateInput.focus();
        await enterRate(rateInput, '10,55', 3);
        expect(rateInput.value).toBe('10,55');
        expect(rateInput.selectionStart).toBe(3);
        await enterRate(rateInput, '10,');
        expect(rateInput.value).toBe('10,');
        expect(receiveInput.value).toBe('1000.00');

        await enterRate(rateInput, '10.7568');
        expect(rateInput.value).toBe('10.7568');
        expect(component.transferDraft().rate).toBe(10.757);
        rateInput.dispatchEvent(new FocusEvent('blur'));
        await syncView();
        expect(rateInput.value).toBe('10,757');

        await enterRate(rateInput, '10.');
        rateInput.dispatchEvent(new FocusEvent('blur'));
        await syncView();
        expect(rateInput.value).toBe('10');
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
        const rateLabel = host.querySelector('.transfer-rate__label');
        const rateInput = host.querySelector<HTMLInputElement>('input#account-transfer-rate')!;
        const receiveInput = host.querySelector<HTMLInputElement>(
            '.transfer-amount-card--deposit input',
        )!;

        expect(rateLabel?.textContent).toContain('USD → BYN');
        expect(rateInput.value).toBe('2,703');

        await enterRate(rateInput, '');
        expect(rateInput.value).toBe('');
        expect(rateLabel?.textContent).toContain('USD → BYN');
        expect(component.canSubmitTransfer()).toBe(false);

        await enterRate(rateInput, '2.5');
        expect(component.transferDraft().rate).toBe(0.4);
        expect(receiveInput.value).toBe('40.00');

        await enterRate(rateInput, '0,5');
        rateInput.dispatchEvent(new FocusEvent('blur'));
        await syncView();
        expect(rateLabel?.textContent).toContain('USD → BYN');
        expect(rateInput.value).toBe('0,5');
        expect(component.transferDraft().rate).toBe(2);
        expect(receiveInput.value).toBe('200.00');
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

        expect(host.querySelector('.transfer-grid')).toBeNull();
        expect(host.querySelector('.transfer-flow')).not.toBeNull();
        expect(host.querySelector('.transfer-panel--from')).not.toBeNull();
        expect(host.querySelector('.transfer-panel--to')).not.toBeNull();
        expect(host.querySelector('.transfer-direction')).not.toBeNull();
        expect(host.querySelector('.transfer-conversion-card')).not.toBeNull();
        expect(host.querySelector('.transfer-description.transfer-field')).not.toBeNull();
        expect(host.querySelector('.transfer-amount-card--withdraw')).not.toBeNull();
        expect(host.querySelector('.transfer-amount-card--deposit')).not.toBeNull();
        expect(
            getComputedStyle(host.querySelector<HTMLElement>('.transfer-conversion-card')!)
                .alignItems,
        ).toBe('center');
        expect(host.textContent ?? '').toContain('К списанию');
        expect(host.textContent ?? '').toContain('К зачислению');
        expect(host.textContent ?? '').toContain('Будет списано');
        expect(host.textContent ?? '').toContain('Будет зачислено');
        expect(component.transferReceiveAmountLabel()).toBe('37.00 USD');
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
