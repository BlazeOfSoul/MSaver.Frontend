import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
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
    };
    const category = { id: 'food', name: 'Продукты', color: '#336699', type: 'Debit' };
    const account = { id: 'card', name: 'Карта', currencyCode: 'BYN' };
    const limit = { accountId: 'card', categoryId: 'food', amount: 50 };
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
        TestBed.configureTestingModule({
            imports: [ExpensePlanComponent],
            providers: [{ provide: HomeApiService, useValue: api }],
        });
        fixture = TestBed.createComponent(ExpensePlanComponent);
        host = fixture.nativeElement;
        fixture.componentRef.setInput('month', new Date(2024, 3, 1));
        fixture.componentRef.setInput('categories', [category]);
        fixture.componentRef.setInput('accounts', [account]);
        fixture.componentRef.setInput('accountId', 'all');
        fixture.componentRef.setInput('transactions', [
            { account, category, amount: -68.9, date: '2024-02-05T02:00:00Z' },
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
        action('Убрать из плана');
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
        expect(host.querySelector('.summary')).toBeNull();
        expect(host.textContent).toContain('Продукты');
    });

    it('creates a plan from an unplanned category with a suggested amount', async () => {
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

    it('copies selected December amounts into January, skipping filled categories and other accounts', async () => {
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
        expect(host.textContent).toContain('План на январь');
        expect(api.getBudgets).toHaveBeenCalledOnce();
        host.querySelector<HTMLElement>('.plan-actions ms-button:last-child')!.click();
        await render();
        expect(api.getBudgets).toHaveBeenLastCalledWith(2026, 12, expect.any(String));
        const boxes = host.querySelectorAll<HTMLInputElement>('.choices input');
        expect(boxes).toHaveLength(2);
        expect(boxes[0].checked).toBe(true);
        boxes[0].click();
        await render();
        expect(host.querySelector('.copy-total')?.textContent).toContain('30,00 Br');
        api.copyPreviousBudgets.mockReturnValueOnce(throwError(() => new Error('offline')));
        action('Скопировать');
        await render();
        expect(host.querySelector('[role=alert]')).not.toBeNull();
        expect(boxes[0].checked).toBe(false);
        api.copyPreviousBudgets.mockReturnValueOnce(of(1));
        action('Скопировать');
        await render();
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
});
