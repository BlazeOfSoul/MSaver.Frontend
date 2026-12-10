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

    it('renders category chips and hides delete actions for system categories', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('.ui-category-remove')).toBeNull();
        host.querySelector<HTMLButtonElement>('.ui-category-edit')!.click();
        fixture.detectChanges();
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

    it('emits add and delete events', () => {
        const addSpy = vi.fn();
        const deleteSpy = vi.fn();
        component.add.subscribe(addSpy);
        component.deleteCategory.subscribe(deleteSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.querySelector('.ui-category-remove')).toBeNull();
        host.querySelector<HTMLButtonElement>('.ui-category-edit')!.click();
        fixture.detectChanges();
        host.querySelector<HTMLButtonElement>(
            '[data-testid="open-income-category-dialog"]',
        )?.click();
        host.querySelector<HTMLButtonElement>('.category-chip__action')?.click();

        expect(addSpy).toHaveBeenCalledOnce();
        expect(deleteSpy).toHaveBeenCalledWith('salary-id');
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
        expect(names()).toEqual(['Group 0', 'Group 1']);
        const toggle = host.querySelector<HTMLButtonElement>('.ui-cat-toggle')!;
        toggle.click();
        fixture.detectChanges();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        expect(names()).toHaveLength(5);
        host.querySelector<HTMLButtonElement>('[data-ui-category-next]')!.click();
        fixture.detectChanges();
        expect(names()).toEqual(['Group 5', 'Group 6', 'Group 7']);
        fixture.componentRef.setInput('filterText', 'Group 1');
        fixture.componentRef.setInput('categories', [items[1]]);
        fixture.detectChanges();
        expect(names()).toEqual(['Group 1']);
        expect(host.querySelector('.ui-cat-pages')).toBeNull();
    });

    it('does not render priority move actions in category chips', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const moveButtons = host.querySelectorAll<HTMLButtonElement>('.category-chip__move');

        expect(moveButtons).toHaveLength(0);
    });

    it('hides delete actions for debt categories even when they are not marked as system', () => {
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
        host.querySelector<HTMLButtonElement>('.ui-category-edit')!.click();
        fixture.detectChanges();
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
