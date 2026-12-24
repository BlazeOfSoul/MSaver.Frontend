import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CategoryBreakdownItem } from '../../home-page.models';
import { CategoryGroupPanelComponent } from './category-group-panel.component';

function category(overrides: Partial<CategoryBreakdownItem>): CategoryBreakdownItem {
    return {
        id: 'category-id',
        name: 'Category',
        amount: '0.00 Br',
        amountValue: 0,
        progress: 0,
        color: '#23c78b',
        type: 'income',
        tone: 'good',
        isSystem: false,
        ...overrides,
    };
}

describe('CategoryGroupPanelComponent', () => {
    let fixture: ComponentFixture<CategoryGroupPanelComponent>;
    let component: CategoryGroupPanelComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [CategoryGroupPanelComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(CategoryGroupPanelComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('title', 'Income');
        fixture.componentRef.setInput('addButtonTestId', 'open-income-category-dialog');
        fixture.componentRef.setInput('addButtonAriaLabel', 'Add income category');
        fixture.componentRef.setInput('railAriaLabel', 'Income categories');
        fixture.componentRef.setInput('emptyText', 'No income categories.');
        fixture.componentRef.setInput('categories', [
            category({ id: 'salary-id', name: 'Salary', color: '#23c78b', isSystem: false }),
            category({ id: 'debt-id', name: 'Debt', color: '#ff6f91', isSystem: true }),
        ]);
        fixture.componentRef.setInput('saving', false);
    });

    it('renders category chips and hides edit actions for system categories', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const rail = host.querySelector<HTMLElement>('.category-rail');
        const chips = Array.from(host.querySelectorAll<HTMLElement>('.category-chip'));
        const salaryChip = chips.find((chip) => chip.textContent?.includes('Salary'));
        const debtChip = chips.find((chip) => chip.textContent?.includes('Debt'));

        expect(host.querySelector('h2')?.textContent).toContain('Income');
        expect(rail?.getAttribute('aria-label')).toBe('Income categories');
        expect(salaryChip?.style.getPropertyValue('--category-color')).toBe('#23c78b');
        expect(salaryChip?.querySelector('.category-chip__action')).not.toBeNull();
        expect(debtChip?.querySelector('.category-chip__action')).toBeNull();
        expect(host.textContent).not.toContain('0.00 Br');
    });

    it('opens the selected category for editing directly from its row', () => {
        const addSpy = vi.fn();
        const editSpy = vi.fn();
        component.add.subscribe(addSpy);
        component.editCategory.subscribe(editSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>(
            '[data-testid="open-income-category-dialog"]',
        )?.click();
        host.querySelector<HTMLButtonElement>(
            '[aria-label="Действия с категорией «Salary»"]',
        )!.click();

        fixture.detectChanges();
        const trigger = host.querySelector<HTMLButtonElement>('.row-actions-trigger')!;
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        fixture.detectChanges();
        expect(host.querySelector('.row-actions-popover')).toBeNull();
        expect(document.activeElement).toBe(trigger);
        trigger.click();
        fixture.detectChanges();
        host.querySelector<HTMLButtonElement>('.row-actions-popover button')!.click();
        expect(addSpy).toHaveBeenCalledOnce();
        expect(editSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'salary-id' }));
    });

    it('pages a long list and returns to the first result when the search changes', () => {
        const items = Array.from({ length: 8 }, (_, index) =>
            category({ id: String(index), name: 'Group ' + index }),
        );
        fixture.componentRef.setInput('categories', items);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const names = () =>
            Array.from(host.querySelectorAll('.category-chip__name'), (el) =>
                el.textContent?.trim(),
            );
        expect(names()).toEqual(['Group 0', 'Group 1', 'Group 2', 'Group 3', 'Group 4']);
        expect(host.textContent).not.toContain('Развернуть');
        expect(host.querySelector('[data-ui-category-prev]')?.getAttribute('aria-disabled')).toBe(
            'true',
        );
        expect(host.querySelector('.ui-cat-pages [aria-live]')?.textContent).toContain('1–5 из 8');
        host.querySelector<HTMLElement>('[data-ui-category-next]')!.click();
        fixture.detectChanges();
        expect(names()).toEqual(['Group 5', 'Group 6', 'Group 7']);
        expect(host.querySelector('[data-ui-category-next]')?.getAttribute('aria-disabled')).toBe(
            'true',
        );
        fixture.componentRef.setInput('filterText', 'Group 1');
        fixture.componentRef.setInput('categories', [items[1]]);
        fixture.detectChanges();
        expect(names()).toEqual(['Group 1']);
        expect(host.querySelector('.ui-cat-pages')).toBeNull();
    });

    it('edits the category on the current page and moves back when its last category is removed', () => {
        const items = Array.from({ length: 6 }, (_, index) =>
            category({ id: String(index), name: 'Group ' + index }),
        );
        fixture.componentRef.setInput('categories', items);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        host.querySelector<HTMLElement>('[data-ui-category-next]')!.click();
        fixture.detectChanges();
        expect(host.querySelector('.category-chip__name')?.textContent).toContain('Group 5');
        const edit = vi.fn();
        component.editCategory.subscribe(edit);
        host.querySelector<HTMLButtonElement>('.row-actions-trigger')!.click();
        fixture.detectChanges();
        host.querySelector<HTMLButtonElement>('.row-actions-popover button')!.click();
        expect(edit).toHaveBeenCalledWith(items[5]);

        fixture.componentRef.setInput('categories', items.slice(0, 5));
        fixture.detectChanges();
        expect(host.querySelectorAll('.category-chip')).toHaveLength(5);
        expect(host.querySelector('.ui-cat-pages')).toBeNull();
        fixture.componentRef.setInput('categories', items);
        fixture.detectChanges();
        expect(host.querySelector('[data-ui-category-prev]')?.getAttribute('aria-disabled')).toBe(
            'true',
        );
    });

    it('pages read-only categories independently of editing and resets for another search', () => {
        const items = Array.from({ length: 11 }, (_, index) =>
            category({ id: String(index), name: 'Protected ' + index, isSystem: true }),
        );
        fixture.componentRef.setInput('categories', items);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('.row-actions-trigger')).toBeNull();
        const next = host.querySelector<HTMLElement>('[data-ui-category-next]')!;
        next.click();
        fixture.detectChanges();
        next.click();
        fixture.detectChanges();
        expect(host.querySelectorAll('.category-chip')).toHaveLength(1);
        fixture.componentRef.setInput('filterText', 'protected');
        fixture.detectChanges();
        expect(host.querySelector('.category-chip__name')?.textContent).toContain('Protected 0');
        expect(host.querySelectorAll('.category-chip')).toHaveLength(5);
        fixture.componentRef.setInput('filterText', 'missing');
        fixture.componentRef.setInput('categories', []);
        fixture.detectChanges();
        expect(host.textContent).toContain('Нет совпадений');
        expect(host.querySelector('.ui-cat-foot')).toBeNull();
    });

    it('does not render priority move actions in category chips', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const moveButtons = host.querySelectorAll<HTMLButtonElement>('.category-chip__move');

        expect(moveButtons).toHaveLength(0);
    });

    it('hides edit actions for debt categories even when they are not marked as system', () => {
        fixture.componentRef.setInput('categories', [
            category({ id: 'salary-id', name: 'Salary', isSystem: false }),
            category({
                id: 'debt-given-id',
                name: 'Дано в долг (-)',
                isSystem: false,
                type: 'expense',
            }),
        ]);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const chips = Array.from(host.querySelectorAll<HTMLElement>('.category-chip'));
        const salaryChip = chips.find((chip) => chip.textContent?.includes('Salary'));
        const debtChip = chips.find((chip) => chip.textContent?.includes('Дано в долг'));

        expect(salaryChip?.querySelector('.category-chip__action')).not.toBeNull();
        expect(debtChip?.querySelector('.category-chip__action')).toBeNull();
    });

    it('renders the empty state when there are no categories', () => {
        fixture.componentRef.setInput('categories', []);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('.category-rail')).toBeNull();
        expect(host.textContent).toContain('No income categories.');
    });
});
