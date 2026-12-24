import { CdkDropList } from '@angular/cdk/drag-drop';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { CategoryBreakdownItem, TagGroupItem } from '../../home-page.models';
import { CategoriesTabComponent } from './categories-tab.component';

function category(overrides: Partial<CategoryBreakdownItem>): CategoryBreakdownItem {
    return {
        id: 'category-id',
        name: 'Категория',
        amount: '0,00 Br',
        amountValue: 0,
        progress: 0,
        color: '#23c78b',
        type: 'income',
        tone: 'good',
        isSystem: false,
        ...overrides,
    };
}

describe('CategoriesTabComponent', () => {
    let fixture: ComponentFixture<CategoriesTabComponent>;
    let component: CategoriesTabComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [CategoriesTabComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(CategoriesTabComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('incomeCategories', []);
        fixture.componentRef.setInput('expenseCategories', []);
        fixture.componentRef.setInput('tagGroups', []);
        fixture.componentRef.setInput('newIncomeCategory', '');
        fixture.componentRef.setInput('newExpenseCategory', '');
        fixture.componentRef.setInput('newTagGroup', '');
        fixture.componentRef.setInput('newTagGroupColor', '#67a6c1');
        fixture.componentRef.setInput('newIncomeCategoryColor', '#23c78b');
        fixture.componentRef.setInput('newExpenseCategoryColor', '#ff6f91');
        fixture.componentRef.setInput('categoryOptions', []);
        fixture.componentRef.setInput('searchControl', new FormControl('', { nonNullable: true }));
        fixture.componentRef.setInput('saving', false);
    });

    it('shows only the category list and order tabs', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const tabs = Array.from(
            host.querySelectorAll<HTMLButtonElement>('.category-subtabs [role="tab"]'),
        );

        expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
            expect.stringContaining('Категории'),
            expect.stringContaining('Порядок'),
        ]);
        expect(host.querySelector('ms-planning-tab')).toBeNull();
    });

    it('supports arrow and edge-key navigation across category subtabs', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const itemTab = host.querySelector<HTMLButtonElement>(
            '[data-testid="category-subtab-items"]',
        );
        const orderTab = host.querySelector<HTMLButtonElement>(
            '[data-testid="category-subtab-order"]',
        );

        itemTab?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
        fixture.detectChanges();

        expect(component.activeSubtab()).toBe('order');
        expect(document.activeElement).toBe(orderTab);

        orderTab?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
        fixture.detectChanges();

        expect(component.activeSubtab()).toBe('items');
        expect(document.activeElement).toBe(itemTab);

        itemTab?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
        fixture.detectChanges();

        expect(component.activeSubtab()).toBe('order');
        expect(document.activeElement).toBe(orderTab);
    });

    it('uses saved category colors in category and tag rails', () => {
        const tags: TagGroupItem[] = [
            {
                id: 'tag-id',
                name: 'Дом',
                color: '#67a6c1',
                categories: [
                    {
                        id: 'nested-id',
                        name: 'Интернет',
                        color: '#c77dff',
                        type: 'expense',
                    },
                ],
            },
        ];

        fixture.componentRef.setInput('incomeCategories', [
            category({ id: 'salary-id', name: 'Зарплата', color: '#23c78b', type: 'income' }),
        ]);
        fixture.componentRef.setInput('expenseCategories', [
            category({ id: 'food-id', name: 'Продукты', color: '#ff6f91', type: 'expense' }),
        ]);
        fixture.componentRef.setInput('tagGroups', tags);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('.tag-summary')!.click();
        fixture.detectChanges();
        const rails = host.querySelectorAll('.category-rail');
        const chips = Array.from(host.querySelectorAll<HTMLElement>('.category-chip'));
        const salaryChip = chips.find((chip) => chip.textContent?.includes('Зарплата'));
        const foodChip = chips.find((chip) => chip.textContent?.includes('Продукты'));
        const nestedChip = host.querySelector<HTMLElement>('.tag-category-pill');

        expect(rails.length).toBeGreaterThanOrEqual(2);
        expect(salaryChip?.style.getPropertyValue('--category-color')).toBe('#23c78b');
        expect(foodChip?.style.getPropertyValue('--category-color')).toBe('#ff6f91');
        expect(nestedChip?.style.getPropertyValue('--category-color')).toBe('#c77dff');
        expect(nestedChip?.textContent).toContain('Интернет');
        expect(host.textContent).toContain('Категории в теге · 1');
        expect(salaryChip?.textContent).not.toContain('0,00 Br');
        expect(foodChip?.textContent).not.toContain('0,00 Br');
    });

    it('emits selected color when creating a category', () => {
        const emitSpy = vi.fn();
        component.newIncomeCategoryColorChange.subscribe(emitSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>(
            '[data-testid="open-income-category-dialog"]',
        )?.click();
        fixture.detectChanges();

        const colorPicker = host.querySelector<HTMLInputElement>(
            '[data-testid="income-color-picker"]',
        );

        expect(colorPicker).not.toBeNull();

        colorPicker!.value = '#67a6c1';
        colorPicker!.dispatchEvent(new Event('input'));

        expect(emitSpy).toHaveBeenCalledWith('#67a6c1');
    });

    it('creates categories from a modal dialog', () => {
        const addSpy = vi.fn();
        const nameSpy = vi.fn();
        component.addIncomeCategory.subscribe(addSpy);
        component.newIncomeCategoryChange.subscribe(nameSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('.create-form')).toBeNull();

        host.querySelector<HTMLButtonElement>(
            '[data-testid="open-income-category-dialog"]',
        )?.click();
        fixture.detectChanges();

        const dialog = host.querySelector<HTMLElement>('.category-dialog');
        const input = dialog?.querySelector<HTMLInputElement>('input');

        expect(dialog).not.toBeNull();
        expect(dialog?.textContent ?? '').toContain('Новая категория доходов');

        input!.value = 'Премия';
        input!.dispatchEvent(new Event('input'));
        fixture.componentRef.setInput('newIncomeCategory', 'Премия');
        fixture.detectChanges();

        host.querySelector<HTMLButtonElement>('[data-testid="submit-category-dialog"]')?.click();

        expect(nameSpy).toHaveBeenCalledWith('Премия');
        expect(addSpy).toHaveBeenCalledOnce();
    });

    it('renders full-width footer actions in category and tag dialogs', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>(
            '[data-testid="open-income-category-dialog"]',
        )?.click();
        fixture.detectChanges();

        let footerButtons = Array.from(
            host.querySelectorAll<HTMLElement>(
                '.category-dialog:not(.tag-dialog) .category-dialog__footer ms-button',
            ),
        );

        expect(footerButtons).toHaveLength(2);
        expect(
            footerButtons.every((button) => button.classList.contains('ms-btn-full-width')),
        ).toBe(true);

        component.closeCategoryDialog();
        fixture.detectChanges();

        host.querySelector<HTMLButtonElement>('[data-testid="open-tag-dialog"]')?.click();
        fixture.detectChanges();

        footerButtons = Array.from(
            host.querySelectorAll<HTMLElement>('.tag-dialog .category-dialog__footer ms-button'),
        );

        expect(footerButtons).toHaveLength(2);
        expect(
            footerButtons.every((button) => button.classList.contains('ms-btn-full-width')),
        ).toBe(true);
    });

    it('edits a copy, keeps it on failure, and leaves the creation draft untouched', () => {
        fixture.componentRef.setInput('expenseCategories', [
            category({ id: 'food', name: 'Еда', type: 'expense' }),
        ]);
        fixture.componentRef.setInput('newExpenseCategory', 'Черновик');
        const update = vi.fn();
        component.updateCategory.subscribe(update);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>(
            '[aria-label="Действия с категорией «Еда»"]',
        )!.click();
        fixture.detectChanges();
        host.querySelector<HTMLButtonElement>('.row-actions-popover button')!.click();
        fixture.detectChanges();
        expect(component.categoryDialogName()).toBe('Еда');
        expect(component.categoryDialogColor()).toBe('#23c78b');
        component.setCategoryDialogName('  Продукты ');
        component.setCategoryDialogColor('#112233');
        fixture.detectChanges();
        host.querySelector<HTMLElement>('[data-testid="submit-category-dialog"]')!.click();
        expect(update).toHaveBeenCalledWith({ id: 'food', name: 'Продукты', color: '#112233' });
        fixture.componentRef.setInput('categorySaveError', 'Название занято');
        fixture.detectChanges();
        expect(host.querySelector('[role="alert"]')?.textContent).toContain('Название занято');
        expect(component.categoryDialogName().trim()).toBe('Продукты');
        fixture.componentRef.setInput('categorySaveRevision', 1);
        fixture.detectChanges();
        expect(host.querySelector('[role="dialog"]')).toBeNull();
        component.openCategoryDialog('expense');
        expect(component.categoryDialogName()).toBe('Черновик');
    });

    it('can cancel and confirm deletion directly from the category menu', () => {
        const remove = vi.fn();
        component.deleteCategory.subscribe(remove);
        fixture.componentRef.setInput('incomeCategories', [category({ id: 'salary' })]);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const request = () => {
            host.querySelector<HTMLButtonElement>('.row-actions-trigger')!.click();
            fixture.detectChanges();
            host.querySelector<HTMLButtonElement>('.row-actions-destructive')!.click();
            fixture.detectChanges();
        };
        request();
        expect(host.querySelector('[role=dialog]')).toBeNull();
        host.querySelector<HTMLElement>('[role=alertdialog] ms-button')!.click();
        fixture.detectChanges();
        expect(host.querySelector('[role=alertdialog]')).toBeNull();
        request();
        expect(remove).not.toHaveBeenCalled();
        host.querySelector<HTMLElement>('[role=alertdialog] ms-button.ms-btn-danger')!.click();
        expect(remove).toHaveBeenCalledExactlyOnceWith('salary');
        fixture.componentRef.setInput('categorySaveRevision', 1);
        fixture.detectChanges();
        expect(host.querySelector('[role=alertdialog]')).toBeNull();
    });

    it('does not render edit actions for system categories', () => {
        fixture.componentRef.setInput('incomeCategories', [
            category({ id: 'salary-id', name: 'Зарплата', isSystem: false }),
            category({
                id: 'debt-id',
                name: 'Взято в долг (+)',
                displayName: 'Я взял в долг',
                isSystem: true,
            }),
        ]);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const salaryChip = Array.from(host.querySelectorAll<HTMLElement>('.category-chip')).find(
            (chip) => chip.textContent?.includes('Зарплата'),
        );
        const debtChip = Array.from(host.querySelectorAll<HTMLElement>('.category-chip')).find(
            (chip) => chip.textContent?.includes('Я взял в долг'),
        );

        expect(salaryChip?.querySelector('.category-chip__action')).not.toBeNull();
        expect(debtChip?.querySelector('.category-chip__action')).toBeNull();
    });

    it('shows income immediately, renders only one group and submits both groups after a drop', () => {
        const reordered = vi.fn();
        component.reorderCategories.subscribe(reordered);
        const income = ['salary', 'gift'].map((id) => category({ id, type: 'income' }));
        const expense = ['food', 'rent', 'taxi'].map((id) => category({ id, type: 'expense' }));
        fixture.componentRef.setInput('incomeCategories', income);
        fixture.componentRef.setInput('expenseCategories', expense);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('#category-tab-order')!.click();
        fixture.detectChanges();
        const visibleIds = () =>
            Array.from(
                host.querySelectorAll<HTMLElement>('[data-testid="category-order-row"]'),
                (row) => row.dataset['categoryId'],
            );
        expect(visibleIds()).toEqual(['salary', 'gift']);
        expect(host.querySelectorAll('[data-testid="category-order-section"]')).toHaveLength(1);
        expect(
            host.querySelector('#category-order-tab-income')?.getAttribute('aria-selected'),
        ).toBe('true');
        expect(
            host.querySelector('#category-order-panel-income')?.getAttribute('aria-labelledby'),
        ).toBe('category-order-tab-income');

        host.querySelector<HTMLButtonElement>('#category-order-tab-expense')!.click();
        fixture.detectChanges();
        expect(host.querySelector('#category-order-panel-income')).toBeNull();
        expect(visibleIds()).toEqual(['food', 'rent', 'taxi']);
        expect(host.querySelectorAll('[data-testid="drag-category-handle"]')).toHaveLength(3);
        fixture.debugElement
            .query(By.directive(CdkDropList))
            .triggerEventHandler('cdkDropListDropped', {
                previousIndex: 2,
                currentIndex: 0,
                item: { data: expense[2] },
            });
        expect(reordered).toHaveBeenCalledExactlyOnceWith([
            'salary',
            'gift',
            'taxi',
            'food',
            'rent',
        ]);
    });

    it('ignores a drop when nothing moved, the active list changed or a save is pending', () => {
        const first = category({ id: 'salary' }),
            second = category({ id: 'gift' });
        fixture.componentRef.setInput('incomeCategories', [first, second]);
        const reordered = vi.fn();
        component.reorderCategories.subscribe(reordered);
        component.dropCategoryOrder({ previousIndex: 1, currentIndex: 1, item: { data: second } });
        component.dropCategoryOrder({
            previousIndex: 1,
            currentIndex: 0,
            item: { data: category({ id: 'unrelated' }) },
        });
        fixture.componentRef.setInput('saving', true);
        component.dropCategoryOrder({ previousIndex: 1, currentIndex: 0, item: { data: second } });
        expect(reordered).not.toHaveBeenCalled();
    });

    it('moves a focused category with arrows, Home and End and leaves the other type in order', () => {
        fixture.componentRef.setInput('incomeCategories', [category({ id: 'salary' })]);
        const expenses = ['food', 'rent', 'taxi', 'gifts'].map((id) =>
            category({ id, type: 'expense' }),
        );
        fixture.componentRef.setInput('expenseCategories', expenses);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('#category-tab-order')!.click();
        fixture.detectChanges();
        const tab = host.querySelector<HTMLButtonElement>('#category-order-tab-income')!;
        tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        fixture.detectChanges();
        expect(document.activeElement?.id).toBe('category-order-tab-expense');
        const moved = vi.fn();
        component.reorderCategories.subscribe(moved);
        const handle = host.querySelector<HTMLButtonElement>(
            '[data-category-id="taxi"] .category-order-row__drag-handle',
        )!;
        handle.focus();
        for (const [key, expected] of [
            ['ArrowUp', ['salary', 'food', 'taxi', 'rent', 'gifts']],
            ['ArrowDown', ['salary', 'food', 'rent', 'gifts', 'taxi']],
            ['Home', ['salary', 'taxi', 'food', 'rent', 'gifts']],
            ['End', ['salary', 'food', 'rent', 'gifts', 'taxi']],
        ] as const) {
            handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
            expect(moved).toHaveBeenLastCalledWith(expected);
            expect(document.activeElement).toBe(handle);
        }
        host.querySelector<HTMLButtonElement>('#category-tab-items')!.click();
        fixture.detectChanges();
        host.querySelector<HTMLButtonElement>('#category-tab-order')!.click();
        fixture.detectChanges();
        expect(host.querySelector('#category-order-panel-income')).not.toBeNull();
    });

    it('shows the empty message for the selected type and enables reset if the other type has items', () => {
        fixture.componentRef.setInput('expenseCategories', [
            category({ id: 'food', type: 'expense' }),
        ]);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLButtonElement>('#category-tab-order')!.click();
        fixture.detectChanges();
        expect(host.querySelector('#category-order-panel-income')?.textContent).toContain(
            'Категорий доходов пока нет.',
        );
        expect(
            host
                .querySelector('[data-testid="reset-category-order"]')
                ?.getAttribute('aria-disabled'),
        ).toBe('false');
        host.querySelector<HTMLButtonElement>('#category-order-tab-expense')!.click();
        fixture.componentRef.setInput('expenseCategories', []);
        fixture.detectChanges();
        expect(host.querySelector('#category-order-panel-expense')?.textContent).toContain(
            'Категорий расходов пока нет.',
        );
        expect(
            host
                .querySelector('[data-testid="reset-category-order"]')
                ?.getAttribute('aria-disabled'),
        ).toBe('true');
    });

    it('uses full category order items when category cards are filtered', () => {
        fixture.componentRef.setInput('incomeCategories', [
            category({ id: 'visible-id', name: 'Visible', type: 'income' }),
        ]);
        fixture.componentRef.setInput('incomeCategoryOrderItems', [
            category({ id: 'hidden-id', name: 'Hidden', type: 'income' }),
            category({ id: 'visible-id', name: 'Visible', type: 'income' }),
        ]);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('[data-testid="category-subtab-order"]')?.click();
        fixture.detectChanges();

        const rows = Array.from(
            host.querySelectorAll<HTMLElement>('[data-testid="category-order-row"]'),
        );
        const visibleRow = rows.find((row) => row.textContent?.includes('Visible'));
        const visibleHandle = visibleRow?.querySelector<HTMLElement>(
            '[data-testid="drag-category-handle"]',
        );

        expect(rows.map((row) => row.textContent?.trim())).toEqual([
            expect.stringContaining('Hidden'),
            expect.stringContaining('Visible'),
        ]);
        expect(visibleHandle).not.toBeNull();
    });

    it('keeps category order in a separate subtab and emits reset actions', () => {
        const resetSpy = vi.fn();
        component.resetCategoryOrder.subscribe(resetSpy);
        fixture.componentRef.setInput('incomeCategories', [
            category({ id: 'salary-id', name: 'Salary', type: 'income' }),
        ]);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('.category-order-table')).toBeNull();
        expect(host.querySelector('ms-category-group-panel')).not.toBeNull();

        host.querySelector<HTMLButtonElement>('[data-testid="category-subtab-order"]')?.click();
        fixture.detectChanges();

        expect(host.querySelector('.category-order-table')).not.toBeNull();
        expect(host.querySelector('ms-category-group-panel')).toBeNull();

        host.querySelector<HTMLButtonElement>('[data-testid="reset-category-order"]')?.click();

        expect(resetSpy).toHaveBeenCalledOnce();
    });

    it('creates tags from a modal dialog with a selected color', () => {
        const addSpy = vi.fn();
        const nameSpy = vi.fn();
        const colorSpy = vi.fn();
        component.addTagGroup.subscribe(addSpy);
        component.newTagGroupChange.subscribe(nameSpy);
        component.newTagGroupColorChange.subscribe(colorSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('[data-testid="open-tag-dialog"]')?.click();
        fixture.detectChanges();

        const dialog = host.querySelector<HTMLElement>('.tag-dialog');
        const input = dialog?.querySelector<HTMLInputElement>('input[type="text"]');
        const colorPicker = dialog?.querySelector<HTMLInputElement>(
            '[data-testid="tag-color-picker"]',
        );

        expect(dialog).not.toBeNull();
        expect(input).not.toBeNull();
        expect(colorPicker).not.toBeNull();

        input!.value = 'Subscriptions';
        input!.dispatchEvent(new Event('input'));
        fixture.componentRef.setInput('newTagGroup', 'Subscriptions');

        colorPicker!.value = '#e8b45d';
        colorPicker!.dispatchEvent(new Event('input'));
        fixture.componentRef.setInput('newTagGroupColor', '#e8b45d');
        fixture.detectChanges();

        const preview = dialog?.querySelector<HTMLElement>('.tag-preview');

        expect(preview?.style.getPropertyValue('--tag-color')).toBe('#e8b45d');

        host.querySelector<HTMLButtonElement>('[data-testid="submit-tag-dialog"]')?.click();

        expect(nameSpy).toHaveBeenCalledWith('Subscriptions');
        expect(colorSpy).toHaveBeenCalledWith('#e8b45d');
        expect(addSpy).toHaveBeenCalledOnce();
    });

    it('keeps the tag modal open when pointer selection starts inside and ends on the backdrop', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('[data-testid="open-tag-dialog"]')?.click();
        fixture.detectChanges();

        const backdrop = host.querySelector<HTMLElement>('.category-dialog-backdrop');
        const dialog = host.querySelector<HTMLElement>('.tag-dialog');

        expect(backdrop).not.toBeNull();
        expect(dialog).not.toBeNull();

        dialog!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        backdrop!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        fixture.detectChanges();

        expect(component.isTagDialogOpen()).toBe(true);
    });

    it('keeps the category modal open when pointer selection starts inside and ends on the backdrop', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>(
            '[data-testid="open-income-category-dialog"]',
        )?.click();
        fixture.detectChanges();

        const backdrop = host.querySelector<HTMLElement>('.category-dialog-backdrop');
        const dialog = host.querySelector<HTMLElement>('.category-dialog');

        expect(backdrop).not.toBeNull();
        expect(dialog).not.toBeNull();

        dialog!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        backdrop!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        fixture.detectChanges();

        expect(component.isCategoryDialogOpen()).toBe(true);
    });

    it('closes the tag modal only when the pointer starts on the backdrop', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('[data-testid="open-tag-dialog"]')?.click();
        fixture.detectChanges();

        const backdrop = host.querySelector<HTMLElement>('.category-dialog-backdrop');

        expect(backdrop).not.toBeNull();

        backdrop!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        backdrop!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        fixture.detectChanges();

        expect(component.isTagDialogOpen()).toBe(false);
    });

    it('filters out categories already assigned to a tag', () => {
        fixture.componentRef.setInput('categoryOptions', [
            { value: 'food-id', label: 'Food' },
            { value: 'rent-id', label: 'Rent' },
        ]);

        const options = component.categoryOptionsForTag({
            id: 'tag-id',
            name: 'Home',
            color: '#67a6c1',
            categories: [{ id: 'food-id', name: 'Food', color: '#ff6f91', type: 'expense' }],
        });

        expect(options).toEqual([{ value: 'rent-id', label: 'Rent' }]);
    });
});
