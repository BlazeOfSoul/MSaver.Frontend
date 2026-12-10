import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TagGroupItem } from '../../home-page.models';
import { TagGroupCardComponent } from './tag-group-card.component';

const group: TagGroupItem = {
    id: 'home-tag',
    name: 'Home',
    color: '#67a6c1',
    categories: [
        {
            id: 'internet-id',
            name: 'Internet',
            color: '#c77dff',
            type: 'expense',
        },
    ],
};

describe('TagGroupCardComponent', () => {
    let fixture: ComponentFixture<TagGroupCardComponent>;
    let component: TagGroupCardComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TagGroupCardComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(TagGroupCardComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('group', group);
        fixture.componentRef.setInput('availableCategoryOptions', [
            { value: 'rent-id', label: 'Rent' },
        ]);
        fixture.componentRef.setInput('saving', false);
    });

    it('renders the tag color, title and assigned categories', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const summary = host.querySelector<HTMLButtonElement>('.tag-summary')!;
        expect(summary.getAttribute('aria-expanded')).toBe('false');
        summary.click();
        fixture.detectChanges();
        const card = host.querySelector<HTMLElement>('.tag-group-card');
        const category = host.querySelector<HTMLElement>('.tag-category-pill');

        expect(card?.style.getPropertyValue('--tag-color')).toBe('#67a6c1');
        expect(summary.querySelector('strong')?.textContent).toContain('Home');
        expect(host.textContent).toContain('Категории в теге · 1');
        expect(category?.style.getPropertyValue('--category-color')).toBe('#c77dff');
        expect(category?.textContent).toContain('Internet');
    });

    it('emits tag and category actions and ignores empty category selections', () => {
        const deleteTagSpy = vi.fn();
        const assignSpy = vi.fn();
        const removeSpy = vi.fn();
        component.deleteTag.subscribe(deleteTagSpy);
        component.assignCategoryToTag.subscribe(assignSpy);
        component.removeCategoryFromTag.subscribe(removeSpy);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const summary = host.querySelector<HTMLButtonElement>('.tag-summary')!;
        expect(summary.getAttribute('aria-expanded')).toBe('false');
        summary.click();
        fixture.detectChanges();

        host.querySelector<HTMLButtonElement>('[data-testid="delete-tag"]')?.click();
        component.onAssignCategory('');
        component.onAssignCategory('rent-id');
        host.querySelector<HTMLButtonElement>('[data-testid="remove-tag-category"]')?.click();

        expect(deleteTagSpy).toHaveBeenCalledWith('home-tag');
        expect(assignSpy).toHaveBeenCalledOnce();
        expect(assignSpy).toHaveBeenCalledWith({ tagId: 'home-tag', categoryId: 'rent-id' });
        expect(removeSpy).toHaveBeenCalledWith({
            tagId: 'home-tag',
            categoryId: 'internet-id',
        });
    });

    it('offers tag deletion in the expanded heading and keeps the category actions separate', () => {
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const summary = host.querySelector<HTMLButtonElement>('.tag-summary')!;
        const deletion = () =>
            host.querySelector<HTMLElement>('.tag-heading [data-testid="delete-tag"]');
        const requested = vi.fn();
        component.deleteTag.subscribe(requested);

        expect(deletion()).toBeNull();
        summary.click();
        fixture.detectChanges();
        expect(deletion()?.getAttribute('aria-label')).toBe('Удалить тег «Home»');
        expect(summary.contains(deletion())).toBe(false);
        expect(host.querySelector('.tag-members [data-testid="delete-tag"]')).toBeNull();

        fixture.componentRef.setInput('saving', true);
        fixture.detectChanges();
        deletion()!.click();
        expect(requested).not.toHaveBeenCalled();
        fixture.componentRef.setInput('saving', false);
        fixture.detectChanges();
        deletion()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(requested).toHaveBeenCalledExactlyOnceWith('home-tag');

        summary.click();
        fixture.detectChanges();
        expect(deletion()).toBeNull();
    });

    it('renders category assignment as a searchable dropdown', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const summary = host.querySelector<HTMLButtonElement>('.tag-summary')!;
        expect(summary.getAttribute('aria-expanded')).toBe('false');
        summary.click();
        fixture.detectChanges();
        const select = host.querySelector<HTMLElement>('ms-select');

        select?.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        const searchInput = select?.querySelector<HTMLInputElement>('.ms-select__search-input');

        expect(searchInput).not.toBeNull();
        expect(searchInput?.placeholder).toBe('Поиск категории');
    });

    it('emits category assignments from the dropdown and resets the pending value', () => {
        const assignSpy = vi.fn();
        component.assignCategoryToTag.subscribe(assignSpy);
        component.selectedCategoryId.set('rent-id');
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const summary = host.querySelector<HTMLButtonElement>('.tag-summary')!;
        expect(summary.getAttribute('aria-expanded')).toBe('false');
        summary.click();
        fixture.detectChanges();

        host.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();
        host.querySelector<HTMLButtonElement>('.ms-select__option')?.click();
        fixture.detectChanges();

        expect(assignSpy).toHaveBeenCalledWith({ tagId: 'home-tag', categoryId: 'rent-id' });
        expect(component.selectedCategoryId()).toBe('');
        expect(host.querySelector('.ms-select__value')?.textContent).toContain(
            'Выберите категорию',
        );
    });

    it('does not emit category assignments while saving', () => {
        const assignSpy = vi.fn();
        component.assignCategoryToTag.subscribe(assignSpy);
        fixture.componentRef.setInput('saving', true);
        fixture.detectChanges();

        component.onAssignCategory('rent-id');

        expect(assignSpy).not.toHaveBeenCalled();
    });

    it('renders empty states when no options or categories are available', () => {
        fixture.componentRef.setInput('group', { ...group, categories: [] });
        fixture.componentRef.setInput('availableCategoryOptions', []);

        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const summary = host.querySelector<HTMLButtonElement>('.tag-summary')!;
        expect(summary.getAttribute('aria-expanded')).toBe('false');
        summary.click();
        fixture.detectChanges();

        expect(host.textContent).toContain('Все доступные категории уже в этом теге.');
        expect(host.textContent).toContain('В этом теге пока нет категорий.');
    });
});
