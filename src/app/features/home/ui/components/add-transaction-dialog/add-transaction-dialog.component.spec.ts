import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AddTransactionDialogComponent } from './add-transaction-dialog.component';
import { TransactionDraft } from '../../home-page.models';

const draft: TransactionDraft = {
    type: 'expense',
    accountId: 'account-id',
    categoryId: 'category-id',
    amount: 12.3,
    date: '2026-06-05',
    description: '',
};

describe('AddTransactionDialogComponent', () => {
    let fixture: ComponentFixture<AddTransactionDialogComponent>;
    let component: AddTransactionDialogComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AddTransactionDialogComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(AddTransactionDialogComponent);
        component = fixture.componentInstance;

        fixture.componentRef.setInput('open', true);
        fixture.componentRef.setInput('saving', false);
        fixture.componentRef.setInput('draft', draft);
        fixture.componentRef.setInput('currencyCode', 'BYN');
        fixture.componentRef.setInput('accountOptions', [{ value: 'account-id', label: 'Main' }]);
        fixture.componentRef.setInput('incomeCategoryOptions', [
            { value: 'income-id', label: 'Salary' },
        ]);
        fixture.componentRef.setInput('expenseCategoryOptions', [
            { value: 'category-id', label: 'Food' },
        ]);
    });

    it('closes only when the backdrop itself is clicked', () => {
        const closeSpy = vi.fn();

        component.close.subscribe(closeSpy);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const backdrop = host.querySelector<HTMLElement>('.dialog-backdrop');
        const dialog = host.querySelector<HTMLElement>('.dialog');

        expect(backdrop).not.toBeNull();
        expect(dialog).not.toBeNull();

        dialog!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        backdrop!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

        expect(closeSpy).not.toHaveBeenCalled();

        backdrop!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        backdrop!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

        expect(closeSpy).toHaveBeenCalledOnce();
    });

    it('keeps the dialog open when pointer selection starts inside and ends on the backdrop', () => {
        const closeSpy = vi.fn();

        component.close.subscribe(closeSpy);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const backdrop = host.querySelector<HTMLElement>('.dialog-backdrop');
        const dialog = host.querySelector<HTMLElement>('.dialog');

        expect(backdrop).not.toBeNull();
        expect(dialog).not.toBeNull();

        dialog!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        backdrop!.dispatchEvent(new MouseEvent('click', { bubbles: true }));

        expect(closeSpy).not.toHaveBeenCalled();
    });

    it('keeps money values in two-decimal format and parses decimal input safely', () => {
        expect(component.formatMoneyAmount(0)).toBe('0.00');
        expect(component.formatMoneyAmount(12)).toBe('12.00');
        expect(component.formatMoneyAmount(12.3)).toBe('12.30');
        expect(component.parseMoneyAmount('12,345')).toBe(12.35);
        expect(component.parseMoneyAmount('abc')).toBe(0);
    });

    it('keeps the typed amount while editing and formats it only after blur', () => {
        const draftSpy = vi.fn();
        component.draftChange.subscribe(draftSpy);
        fixture.detectChanges();

        component.onAmountInput('10,');

        expect(component.amountText()).toBe('10,');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...draft,
            amount: 10,
        });

        component.onAmountInput('10,5');

        expect(component.amountText()).toBe('10,5');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...draft,
            amount: 10.5,
        });

        component.onAmountBlur();

        expect(component.amountText()).toBe('10.50');
    });

    it('removes the initial zero mask when typing starts before the input visually clears', () => {
        const draftSpy = vi.fn();
        const emptyDraft = { ...draft, amount: 0 };
        fixture.componentRef.setInput('draft', emptyDraft);
        component.draftChange.subscribe(draftSpy);
        fixture.detectChanges();

        component.onAmountFocus();
        component.onAmountInput('0.0012,5');

        expect(component.amountText()).toBe('12,5');
        expect(draftSpy).toHaveBeenLastCalledWith({
            ...emptyDraft,
            amount: 12.5,
        });
    });

    it('renders amount as a primary touch-friendly field', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const amountCard = host.querySelector('.dialog__amount-card');

        expect(amountCard).not.toBeNull();
        expect(amountCard?.querySelector('ms-input')).not.toBeNull();
    });

    it('navigates the type slider with the keyboard while preserving the amount', () => {
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const income = host.querySelector<HTMLButtonElement>('[role="radio"][data-type="income"]')!;
        const expense = host.querySelector<HTMLButtonElement>(
            '[role="radio"][data-type="expense"]',
        )!;
        component.draftChange.subscribe((next) => fixture.componentRef.setInput('draft', next));

        expect(expense.tabIndex).toBe(0);
        expense.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        fixture.detectChanges();
        expect(income.getAttribute('aria-checked')).toBe('true');
        expect(document.activeElement).toBe(income);
        expect(component.draft().amount).toBe(draft.amount);

        income.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        fixture.detectChanges();
        expect(expense.getAttribute('aria-checked')).toBe('true');
        expect(document.activeElement).toBe(expense);
    });

    it('submits only a valid draft and rejects partially numeric input', () => {
        const save = vi.fn();
        component.save.subscribe(save);
        component.draftChange.subscribe((next) => fixture.componentRef.setInput('draft', next));
        fixture.detectChanges();
        const form = (fixture.nativeElement as HTMLElement).querySelector('form')!;
        component.onAmountFocus();
        component.onAmountInput('12abc');
        fixture.detectChanges();
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        expect(save).not.toHaveBeenCalled();

        component.onAmountInput('12,50');
        fixture.detectChanges();
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        expect(component.draft().amount).toBe(12.5);
        expect(save).toHaveBeenCalledOnce();
    });

    it('preserves the category option order provided by the dashboard store', () => {
        fixture.componentRef.setInput('expenseCategoryOptions', [
            { value: 'taxi-id', label: 'Taxi', color: '#67a6c1' },
            { value: 'food-id', label: 'Food', color: '#ff6f91' },
            { value: 'books-id', label: 'Books', color: '#e8b45d' },
        ]);

        expect(component.categoryOptions()).toEqual([
            { value: 'taxi-id', label: 'Taxi', color: '#67a6c1' },
            { value: 'food-id', label: 'Food', color: '#ff6f91' },
            { value: 'books-id', label: 'Books', color: '#e8b45d' },
        ]);
    });

    it('renders the selected account currency as a static amount suffix', () => {
        fixture.componentRef.setInput('currencyCode', 'USD');
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const suffix = host.querySelector<HTMLElement>('.dialog__amount-currency');

        expect(suffix?.textContent?.trim()).toBe('USD');
    });

    it('uses a danger amount tone for expense transactions', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const amountCard = host.querySelector<HTMLElement>('.dialog__amount-card');

        expect(amountCard?.classList.contains('dialog__amount-card--expense')).toBe(true);
        expect(amountCard?.classList.contains('dialog__amount-card--income')).toBe(false);
    });

    it('separates account and amount into their own visual sections', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('.dialog__account-section ms-select')).not.toBeNull();
        expect(host.querySelector('.dialog__amount-section .dialog__amount-card')).not.toBeNull();
    });

    it('keeps only the last opened list visible when switching between account and category', () => {
        component.draftChange.subscribe((next) => fixture.componentRef.setInput('draft', next));
        fixture.componentRef.setInput('accountOptions', [
            { value: 'account-id', label: 'Main' },
            { value: 'cash', label: 'Cash' },
        ]);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const [account, category] = host.querySelectorAll<HTMLButtonElement>(
            'ms-select [role="combobox"]',
        );
        const click = (button: HTMLButtonElement) => {
            button.click();
            fixture.detectChanges();
        };

        click(account);
        click(category);
        expect(host.querySelectorAll('[role="listbox"]')).toHaveLength(1);
        expect(account.getAttribute('aria-expanded')).toBe('false');
        expect(category.getAttribute('aria-expanded')).toBe('true');

        click(account);
        expect(category.getAttribute('aria-expanded')).toBe('false');
        click(host.querySelectorAll<HTMLButtonElement>('[role="option"]')[1]);
        click(category);
        expect(account.textContent).toContain('Cash');
        expect(host.querySelectorAll('[role="listbox"]')).toHaveLength(1);
        click(host.querySelector<HTMLButtonElement>('[role="option"]')!);
        expect(host.querySelector('[role="listbox"]')).toBeNull();
        expect(component.draft()).toEqual({ ...draft, accountId: 'cash' });
    });

    it('renders the category dropdown with searchable filtering enabled', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const accountSelect = host.querySelector<HTMLElement>('.dialog__account-section ms-select');
        const categorySelect = host.querySelector<HTMLElement>('.dialog__grid ms-select');

        accountSelect?.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        expect(accountSelect?.querySelector('.ms-select__search-input')).toBeNull();

        categorySelect?.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        const searchInput = categorySelect?.querySelector<HTMLInputElement>(
            '.ms-select__search-input',
        );

        expect(searchInput).not.toBeNull();
        expect(searchInput?.placeholder).toBe('Поиск категории');
    });

    it('renders date and time through an app-styled picker instead of a native datetime-local input', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('input[type="datetime-local"]')).toBeNull();
        expect(host.querySelector('.ms-date-time-picker__trigger')).not.toBeNull();
        expect(host.querySelector('.ms-date-time-picker__dropdown')).toBeNull();

        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        expect(host.querySelector('.ms-date-time-picker__dropdown')).not.toBeNull();
        expect(host.querySelector('input[type="date"]')).toBeNull();
        expect(host.querySelector('input[type="time"]')).toBeNull();
        expect(host.querySelector('.ms-date-time-picker__date-input')).not.toBeNull();
        expect(host.querySelector('.ms-date-time-picker__time-input')).not.toBeNull();
    });

    it('shows the selected date and time in one input line', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const dateTimeValue = host.querySelector<HTMLElement>(
            '.ms-date-time-picker__trigger-input',
        );

        expect(dateTimeValue).not.toBeNull();
        expect(dateTimeValue?.textContent?.trim()).toBe('05.06.2026 00:00');
    });

    it('uses app-styled text fields inside the date and time picker', () => {
        const draftSpy = vi.fn();
        component.draftChange.subscribe(draftSpy);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        const dateInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__date-input');
        const timeInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__time-input');

        expect(dateInput).not.toBeNull();
        expect(timeInput).not.toBeNull();
        expect(host.querySelector('input[type="date"]')).toBeNull();
        expect(host.querySelector('input[type="time"]')).toBeNull();
        expect(dateInput?.type).toBe('text');
        expect(timeInput?.type).toBe('text');
        expect(dateInput?.maxLength).toBe(10);
        expect(dateInput?.value).toBe('05.06.2026');
        expect(timeInput?.value).toBe('00:00');

        dateInput!.value = '08.07.2026';
        dateInput!.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();

        expect(draftSpy).toHaveBeenLastCalledWith({
            ...draft,
            date: '2026-07-08T00:00',
        });
    });

    it('allows clearing date and time picker fields without rewriting the draft date', () => {
        const draftSpy = vi.fn();
        component.draftChange.subscribe(draftSpy);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        const dateInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__date-input');
        const timeInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__time-input');

        dateInput!.value = '';
        dateInput!.dispatchEvent(new Event('input', { bubbles: true }));
        timeInput!.value = '';
        timeInput!.dispatchEvent(new Event('input', { bubbles: true }));

        expect(draftSpy).not.toHaveBeenCalled();
    });

    it('blocks saving while the visible date or time is incomplete', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        const dateInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__date-input')!;
        dateInput.value = '';
        dateInput.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();

        expect(component.dateTimeValid()).toBe(false);
        expect(component.canSave()).toBe(false);
        expect(
            host
                .querySelector<HTMLElement>('.dialog__footer ms-button')
                ?.getAttribute('aria-disabled'),
        ).toBe('true');

        dateInput.value = '08.07.2026';
        dateInput.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();

        expect(component.dateTimeValid()).toBe(true);
        expect(component.canSave()).toBe(true);
    });

    it('keeps the transaction dialog open when Escape closes the date-time picker', () => {
        const closeSpy = vi.fn();
        component.close.subscribe(closeSpy);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        host.querySelector<HTMLInputElement>('.ms-date-time-picker__date-input')?.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
        fixture.detectChanges();

        expect(host.querySelector('.ms-date-time-picker__dropdown')).toBeNull();
        expect(host.querySelector('.dialog')).not.toBeNull();
        expect(closeSpy).not.toHaveBeenCalled();
    });

    it('limits overlong date input to a four digit year immediately', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        const dateInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__date-input');

        expect(dateInput).not.toBeNull();

        dateInput!.value = '060720266666';
        dateInput!.dispatchEvent(new Event('input', { bubbles: true }));

        expect(dateInput!.value).toBe('06.07.2026');
    });

    it('renders the opened date picker as an overlay so form actions do not shift', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        const picker = host.querySelector<HTMLElement>('.ms-date-time-picker__dropdown');

        expect(picker).not.toBeNull();
        expect(getComputedStyle(picker!).position).toBe('absolute');
    });

    it('updates draft date from the app-styled date and time picker fields', () => {
        const draftSpy = vi.fn();
        component.draftChange.subscribe(draftSpy);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.ms-date-time-picker__trigger')?.click();
        fixture.detectChanges();

        const dateInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__date-input');
        const timeInput = host.querySelector<HTMLInputElement>('.ms-date-time-picker__time-input');

        expect(dateInput).not.toBeNull();
        expect(timeInput).not.toBeNull();

        dateInput!.value = '08.07.2026';
        dateInput!.dispatchEvent(new Event('input', { bubbles: true }));

        expect(draftSpy).toHaveBeenLastCalledWith({
            ...draft,
            date: '2026-07-08T00:00',
        });

        fixture.componentRef.setInput('draft', { ...draft, date: '2026-07-08T00:00' });
        fixture.detectChanges();

        timeInput!.value = '09:45';
        timeInput!.dispatchEvent(new Event('input', { bubbles: true }));

        expect(draftSpy).toHaveBeenLastCalledWith({
            ...draft,
            date: '2026-07-08T09:45',
        });
    });
});
