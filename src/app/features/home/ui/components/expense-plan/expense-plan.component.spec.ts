import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, tap, throwError } from 'rxjs';
import { HomeApiService } from '../../../data-access/home-api.service';
import { ExpensePlanComponent } from './expense-plan.component';

describe('ExpensePlanComponent', () => {
    let fixture: ComponentFixture<ExpensePlanComponent>;
    let host: HTMLElement;
    const api = {
        getBudgets: vi.fn(),
        copyPreviousBudgets: vi.fn(),
        upsertBudget: vi.fn(),
        deleteBudget: vi.fn(),
        getTransactions: vi.fn(),
    };
    const category = { id: 'food', name: 'Продукты', color: '#336699', type: 'Debit' };
    const account = { id: 'card', name: 'Карта', currencyCode: 'BYN', isPrimary: true };
    const limit = { accountId: 'card', categoryId: 'food', currencyCode: 'BYN', amount: 50 };
    const action = (name: string) =>
        Array.from(host.querySelectorAll<HTMLElement>('ms-button'))
            .find((el) => el.textContent?.trim() === name)!
            .click();
    const render = async () => {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        vi.resetAllMocks();
        api.getBudgets.mockReturnValue(of({ items: [limit] }));
        api.upsertBudget.mockReturnValue(of(null));
        api.deleteBudget.mockReturnValue(of(null));
        api.getTransactions.mockReturnValue(of({ items: [], totalPages: 1 }));
        TestBed.configureTestingModule({
            imports: [ExpensePlanComponent],
            providers: [{ provide: HomeApiService, useValue: api }],
        });
        fixture = TestBed.createComponent(ExpensePlanComponent);
        host = fixture.nativeElement;
        fixture.componentRef.setInput('month', new Date(2024, 3, 1));
        fixture.componentRef.setInput('categories', [category]);
        fixture.componentRef.setInput('accounts', [account]);
        fixture.componentRef.setInput('currency', 'BYN');
        fixture.componentRef.setInput('rates', new Map());
        fixture.componentRef.setInput('transactions', [
            { account, category, amount: -206.7, date: '2024-02-05T02:00:00Z' },
        ]);
    });

    it('edits an existing limit, fills from history, and retains the draft on a failed save', async () => {
        await render();
        host.querySelector<HTMLButtonElement>('button.row')!.click();
        await render();
        const input = host.querySelector<HTMLInputElement>('input')!;
        expect(input.value).toBe('50');
        input.value = '0';
        input.dispatchEvent(new Event('input'));
        action('Сохранить');
        await render();
        expect(api.upsertBudget).not.toHaveBeenCalled();
        expect(host.querySelector('[role=alert]')).not.toBeNull();

        action('Взять среднее');
        await render();
        expect(input.value).toBe('68,9');
        api.upsertBudget.mockReturnValueOnce(throwError(() => new Error('offline')));
        action('Сохранить');
        await render();
        expect(host.querySelector('[role=alert]')).not.toBeNull();
        expect(input.value).toBe('68,9');
        api.getBudgets.mockReturnValue(of({ items: [{ ...limit, amount: 68.9 }] }));
        action('Сохранить');
        await render();
        expect(api.upsertBudget).toHaveBeenCalledWith({
            accountId: 'card',
            categoryId: 'food',
            amount: 68.9,
            year: 2024,
            month: 4,
            timeZoneId: expect.any(String),
        });
        expect(host.querySelector('[role=dialog]')).toBeNull();
        expect(host.querySelector('.summary')?.textContent).toContain('68,90 Br');
    });

    it('only removes a plan after confirmation and preserves the historical suggestion', async () => {
        await render();
        host.querySelector<HTMLButtonElement>('button.row')!.click();
        await render();
        action('Убрать заданную сумму');
        await render();
        expect(api.deleteBudget).not.toHaveBeenCalled();
        api.getBudgets.mockReturnValue(of({ items: [] }));
        action('Убрать');
        await render();
        expect(api.deleteBudget).toHaveBeenCalledWith({
            accountId: 'card',
            categoryId: 'food',
            year: 2024,
            month: 4,
        });
        expect(host.querySelector('.summary')?.textContent).toContain('68,90 Br');
        expect(host.textContent).toContain('Продукты');
    });

    it('keeps the existing limits if saving a consolidated plan fails', async () => {
        const cash = { ...account, id: 'cash', isPrimary: false };
        fixture.componentRef.setInput('accounts', [account, cash]);
        api.getBudgets.mockReturnValue(
            of({ items: [limit, { ...limit, accountId: 'cash', amount: 20 }] }),
        );
        const remove = vi.fn();
        api.deleteBudget.mockReturnValue(of(null).pipe(tap(remove)));
        api.upsertBudget.mockReturnValueOnce(throwError(() => new Error('offline')));
        await render();
        host.querySelector<HTMLButtonElement>('button.row')!.click();
        await render();
        expect(host.querySelector('input')?.value).toBe('70');
        action('Сохранить');
        await render();
        expect(remove).not.toHaveBeenCalled();
        expect(host.querySelector('[role=alert]')).not.toBeNull();
        api.getBudgets.mockReturnValue(of({ items: [{ ...limit, amount: 70 }] }));
        action('Сохранить');
        await render();
        expect(remove).toHaveBeenCalledOnce();
        expect(api.deleteBudget).toHaveBeenCalledWith(
            expect.objectContaining({ accountId: 'cash' }),
        );
        expect(host.querySelector('.summary')?.textContent).toContain('70,00 Br');
    });

    it('creates a manual override from the automatic average', async () => {
        api.getBudgets.mockReturnValue(of({ items: [] }));
        await render();
        host.querySelector<HTMLButtonElement>('button.row')!.click();
        await render();
        expect(host.querySelector<HTMLInputElement>('input')?.value).toBe('68,9');
        action('Сохранить');
        await render();
        expect(api.upsertBudget).toHaveBeenCalledWith(
            expect.objectContaining({
                accountId: account.id,
                categoryId: category.id,
                amount: 68.9,
            }),
        );
        expect(api.deleteBudget).not.toHaveBeenCalled();
    });

    it('copies selected December amounts into January, grouping accounts and skipping manual overrides', async () => {
        fixture.componentRef.setInput('month', new Date(2027, 0, 1));
        fixture.componentRef.setInput('categories', [
            category,
            { ...category, id: 'travel', name: 'Поездки' },
            { ...category, id: 'cafe', name: 'Кафе' },
        ]);
        api.getBudgets.mockImplementation((year, month) =>
            of({
                items:
                    year === 2026 && month === 12
                        ? [
                              limit,
                              { ...limit, accountId: 'other', categoryId: 'cafe', amount: 888 },
                              {
                                  ...limit,
                                  categoryId: 'travel',
                                  categoryName: 'Поездки',
                                  amount: 20,
                              },
                              { ...limit, categoryId: 'cafe', categoryName: 'Кафе', amount: 30 },
                          ]
                        : [limit],
            }),
        );
        await render();
        expect(host.textContent).toContain('январь');
        expect(api.getBudgets).toHaveBeenCalledOnce();
        host.querySelector<HTMLElement>('.plan-actions ms-button:last-child')!.click();
        await render();
        expect(api.getBudgets).toHaveBeenLastCalledWith(2026, 12, expect.any(String));
        const boxes = host.querySelectorAll<HTMLInputElement>('.choices input');
        expect(boxes).toHaveLength(2);
        expect(boxes[0].checked).toBe(true);
        boxes[0].click();
        await render();
        expect(host.querySelector('.copy-total')?.textContent).toContain('918,00 Br');
        api.copyPreviousBudgets.mockReturnValueOnce(throwError(() => new Error('offline')));
        api.copyPreviousBudgets.mockReturnValue(of(1));
        action('Скопировать');
        await render();
        expect(host.querySelector('[role=alert]')).not.toBeNull();
        expect(boxes[0].checked).toBe(false);
        api.copyPreviousBudgets.mockReturnValueOnce(of(1));
        action('Скопировать');
        await render();
        expect(api.copyPreviousBudgets).toHaveBeenCalledWith({
            accountId: 'other',
            year: 2027,
            month: 1,
            items: [{ categoryId: 'cafe', amount: 888 }],
        });
        expect(api.copyPreviousBudgets).toHaveBeenLastCalledWith({
            accountId: 'card',
            year: 2027,
            month: 1,
            items: [{ categoryId: 'cafe', amount: 30 }],
        });
        expect(api.getBudgets).toHaveBeenLastCalledWith(2027, 1, expect.any(String));
        expect(host.querySelector('[role=dialog]')).toBeNull();
    });

    it('never applies an old selection after changing months', async () => {
        api.getBudgets.mockReturnValue(of({ items: [] }));
        await render();
        host.querySelector<HTMLElement>('.plan-actions ms-button:last-child')!.click();
        await render();
        expect(host.textContent).toContain('Нет сумм для переноса');
        fixture.componentRef.setInput('month', new Date(2025, 0, 1));
        await render();
        expect(host.querySelector('[role=dialog]')).toBeNull();
        expect(api.copyPreviousBudgets).not.toHaveBeenCalled();
    });

    it('ignores a stale response when a new month is selected', async () => {
        const stale = new Subject();
        api.getBudgets.mockReturnValueOnce(stale);
        fixture.detectChanges();
        fixture.componentRef.setInput('month', new Date(2024, 4, 1));
        await render();
        stale.next({ items: [{ ...limit, amount: 99 }] });
        stale.complete();
        await render();
        expect(api.getBudgets).toHaveBeenLastCalledWith(2024, 5, expect.any(String));
        expect(host.querySelector('.summary')?.textContent).toContain('50,00 Br');
        expect(host.textContent).not.toContain('99,00');
    });

    it('shows all purchases together, fetches the missing previous year and saves a single category amount', async () => {
        const cash = { ...account, id: 'cash', isPrimary: false };
        const purchase = {
            account: cash,
            category,
            amount: -15,
            date: '2025-01-03T11:00:00Z',
            description: 'Рынок',
        };
        fixture.componentRef.setInput('month', new Date(2025, 0, 1));
        fixture.componentRef.setInput('accounts', [cash, account]);
        fixture.componentRef.setInput('transactions', [
            purchase,
            { ...purchase, account, amount: -20, description: 'Магазин' },
        ]);
        api.getBudgets.mockReturnValue(of({ items: [] }));
        api.getTransactions.mockReturnValue(
            of({ items: [{ ...purchase, date: '2024-11-05', amount: -360 }], totalPages: 1 }),
        );
        await render();
        expect(api.getTransactions).toHaveBeenCalledWith({
            fromDate: new Date(2024, 0, 1).toISOString(),
            toDate: new Date(2025, 0, 1).toISOString(),
            page: 1,
        });
        const rows = host.querySelectorAll<HTMLButtonElement>('button.row');
        expect(rows).toHaveLength(1);
        expect(rows[0].textContent).toContain('35,00 Br');
        expect(rows[0].textContent).toContain('5,00 Br');
        rows[0].click();
        await render();
        const dialog = host.querySelector('[role=dialog]')!;
        expect(dialog.textContent).toContain('Рынок');
        expect(dialog.textContent).toContain('Магазин');
        expect(dialog.querySelector('summary')?.textContent).toContain('Среднее за 2024 год');
        expect(dialog.querySelectorAll('details strong')).toHaveLength(13);
        expect(dialog.querySelector('input')?.value).toBe('30');
        action('Сохранить');
        await render();
        expect(api.upsertBudget).toHaveBeenCalledOnce();
        expect(api.upsertBudget).toHaveBeenCalledWith(
            expect.objectContaining({ amount: 30, accountId: 'card' }),
        );
    });

    it('loads all pages for the prior year once and recalculates only fallback categories when switching months', async () => {
        const cafe = { ...category, id: 'cafe', name: 'Кафе' };
        fixture.componentRef.setInput('categories', [category, cafe]);
        fixture.componentRef.setInput('transactions', [
            { account, category: cafe, date: '2024-01-02', amount: -90 },
            { account, category: cafe, date: '2024-04-04', amount: -70 },
            { account, category, date: '2024-02-04', amount: -3000 },
        ]);
        api.getBudgets.mockReturnValue(of({ items: [] }));
        api.getTransactions.mockImplementation(({ page }) =>
            of({
                totalPages: 2,
                items: [
                    {
                        account,
                        category,
                        date: page === 1 ? '2023-12-01' : '2023-01-02',
                        amount: -120,
                    },
                ],
            }),
        );
        await render();
        expect(api.getTransactions).toHaveBeenCalledTimes(2);
        expect(host.textContent).toContain('Среднее за 2023 г.');
        expect(host.textContent).toContain('Среднее за 3 мес.');
        expect(host.querySelector('.summary')?.textContent).toContain('50,00 Br');
        fixture.componentRef.setInput('month', new Date(2024, 4, 1));
        await render();
        expect(api.getTransactions).toHaveBeenCalledTimes(2);
        expect(host.querySelector('.summary')?.textContent).toContain('60,00 Br');
        const row = Array.from(host.querySelectorAll('button')).find((b) =>
            b.textContent.includes('Кафе'),
        )!;
        row.click();
        await render();
        expect(host.querySelector('summary')?.textContent).toContain('январь – апрель 2024');
        expect(host.querySelector('input')?.value).toBe('40');
    });
});
