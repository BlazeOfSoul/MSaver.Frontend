import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SelectComponent } from './select';

describe('SelectComponent', () => {
    let fixture: ComponentFixture<SelectComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [SelectComponent],
        }).compileComponents();

        fixture = TestBed.createComponent(SelectComponent);
        fixture.componentRef.setInput('options', [
            { value: 'BYN', label: 'BYN - Белорусский рубль' },
            { value: 'EUR', label: 'EUR - Евро' },
            { value: 'USD', label: 'USD - Доллар США' },
        ]);
        fixture.componentRef.setInput('value', 'BYN');
    });

    it('does not clip the dropdown options when the select is open', () => {
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        const shell = host.querySelector<HTMLElement>('.ms-select__shell');

        expect(host.querySelectorAll('.ms-select__option')).toHaveLength(3);
        expect(getComputedStyle(shell!).overflow).toBe('visible');
    });

    it('filters searchable options by any label text while the dropdown is open', () => {
        fixture.componentRef.setInput('options', [
            { value: 'snacks', label: 'Snacks' },
            { value: 'late-snacks', label: 'Late Snacks' },
            { value: 'salary', label: 'Salary' },
        ]);
        fixture.componentRef.setInput('value', '');
        fixture.componentRef.setInput('searchable', true);
        fixture.componentRef.setInput('searchPlaceholder', 'Search category');
        fixture.componentRef.setInput('emptyText', 'No matches');
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        const searchInput = host.querySelector<HTMLInputElement>('.ms-select__search-input');

        expect(searchInput).not.toBeNull();
        expect(searchInput?.placeholder).toBe('Search category');

        searchInput!.value = 'sna';
        searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();

        const matchingLabels = Array.from(host.querySelectorAll<HTMLElement>('.ms-select__option'))
            .map((option) => option.textContent?.trim())
            .filter(Boolean);

        expect(matchingLabels).toEqual(['Snacks', 'Late Snacks']);

        searchInput!.value = 'rent';
        searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();

        expect(host.querySelectorAll('.ms-select__option')).toHaveLength(0);
        expect(host.querySelector('.ms-select__empty')?.textContent?.trim()).toBe('No matches');
    });

    it('filters searchable options by description text too', () => {
        fixture.componentRef.setInput('options', [
            { value: 'internet', label: 'Internet', description: 'Monthly utilities' },
            { value: 'salary', label: 'Salary', description: 'Work income' },
        ]);
        fixture.componentRef.setInput('value', '');
        fixture.componentRef.setInput('searchable', true);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        const searchInput = host.querySelector<HTMLInputElement>('.ms-select__search-input');

        searchInput!.value = 'utilities';
        searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();

        const matchingLabels = Array.from(host.querySelectorAll<HTMLElement>('.ms-select__option'))
            .map((option) => option.textContent?.trim())
            .filter(Boolean);

        expect(matchingLabels).toEqual(['Internet Monthly utilities']);
    });

    it('does not autofocus the search field on touch devices', () => {
        vi.useFakeTimers();
        const originalMatchMedia = window.matchMedia;

        try {
            Object.defineProperty(window, 'matchMedia', {
                configurable: true,
                writable: true,
                value: vi.fn((query: string) => ({
                    matches: query.includes('pointer: coarse'),
                    media: query,
                    onchange: null,
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                    addEventListener: vi.fn(),
                    removeEventListener: vi.fn(),
                    dispatchEvent: vi.fn(),
                })),
            });

            fixture.componentRef.setInput('searchable', true);
            fixture.detectChanges();

            const host = fixture.nativeElement as HTMLElement;

            host.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
            fixture.detectChanges();
            vi.runOnlyPendingTimers();

            const searchInput = host.querySelector<HTMLInputElement>('.ms-select__search-input');

            expect(searchInput).not.toBeNull();
            expect(document.activeElement).not.toBe(searchInput);
        } finally {
            Object.defineProperty(window, 'matchMedia', {
                configurable: true,
                writable: true,
                value: originalMatchMedia,
            });
            vi.useRealTimers();
        }
    });

    it('resets searchable text when the dropdown closes', () => {
        fixture.componentRef.setInput('searchable', true);
        fixture.detectChanges();

        const component = fixture.componentInstance;
        const host = fixture.nativeElement as HTMLElement;
        const trigger = host.querySelector<HTMLButtonElement>('.ms-select__trigger')!;

        component.searchText.set('eur');
        component.isOpen.set(true);
        fixture.detectChanges();

        const escapeEvent = new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });
        trigger.dispatchEvent(escapeEvent);
        fixture.detectChanges();

        expect(component.isOpen()).toBe(false);
        expect(component.searchText()).toBe('');
        expect(escapeEvent.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(trigger);
    });

    it('exposes combobox, listbox and option semantics', () => {
        fixture.componentRef.setInput('label', 'Валюта');
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const trigger = host.querySelector<HTMLButtonElement>('.ms-select__trigger')!;

        trigger.click();
        fixture.detectChanges();

        const listbox = host.querySelector<HTMLElement>('[role="listbox"]')!;
        const options = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]'));

        expect(trigger.getAttribute('role')).toBe('combobox');
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(trigger.getAttribute('aria-controls')).toBe(listbox.id);
        expect(listbox.getAttribute('aria-labelledby')).toBe(
            host.querySelector<HTMLElement>('.ms-select__label')?.id,
        );
        expect(options).toHaveLength(3);
        expect(options[0].getAttribute('aria-selected')).toBe('true');
        expect(options[1].getAttribute('aria-selected')).toBe('false');
        expect(getComputedStyle(trigger).position).toBe('relative');
    });

    it('supports arrow navigation through the open listbox', () => {
        vi.useFakeTimers();
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const trigger = host.querySelector<HTMLButtonElement>('.ms-select__trigger')!;

        trigger.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'ArrowDown',
                bubbles: true,
                cancelable: true,
            }),
        );
        fixture.detectChanges();
        vi.runOnlyPendingTimers();

        const options = Array.from(host.querySelectorAll<HTMLButtonElement>('.ms-select__option'));
        expect(document.activeElement).toBe(options[0]);

        options[0].dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'End',
                bubbles: true,
                cancelable: true,
            }),
        );
        vi.runOnlyPendingTimers();

        expect(document.activeElement).toBe(options[options.length - 1]);
        vi.useRealTimers();
    });

    it('allows the selected value to wrap when requested', () => {
        fixture.componentRef.setInput('valueWrap', true);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;
        const trigger = host.querySelector<HTMLElement>('.ms-select__trigger');
        const value = host.querySelector<HTMLElement>('.ms-select__value');

        expect(host.classList.contains('ms-select-host--wrap-value')).toBe(true);
        // jsdom retains unresolved custom properties in computed styles.
        expect(getComputedStyle(trigger!).minHeight).toMatch(
            /^(?:56px|var\(--input-height, 56px\))$/,
        );
        expect(getComputedStyle(value!).whiteSpace).toBe('normal');
        expect(getComputedStyle(value!).overflow).toBe('visible');
        expect(getComputedStyle(value!).textOverflow).toBe('clip');
    });

    it('marks dropdowns that must stay inside mobile forms', () => {
        fixture.componentRef.setInput('contained', true);
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        expect(host.classList.contains('ms-select-host--contained')).toBe(true);
    });

    it('keeps contained lists in the form on wide touch screens even near the viewport edge', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: query === '(pointer: coarse)',
        }));
        try {
            fixture.componentRef.setInput('contained', true);
            fixture.detectChanges();
            const trigger = fixture.nativeElement.querySelector(
                '[role="combobox"]',
            ) as HTMLButtonElement;
            vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
                top: window.innerHeight - 80,
                bottom: window.innerHeight - 28,
                height: 52,
            } as DOMRect);
            trigger.click();
            fixture.detectChanges();
            expect(fixture.componentInstance.resolvedDropdownPlacement()).toBe('bottom');
            expect(fixture.componentInstance.dropdownMaxHeight()).toBeNull();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('can place the dropdown above the trigger when requested', () => {
        fixture.componentRef.setInput('dropdownPlacement', 'top');
        fixture.detectChanges();

        const host = fixture.nativeElement as HTMLElement;

        host.querySelector<HTMLButtonElement>('.ms-select__trigger')?.click();
        fixture.detectChanges();

        const dropdown = host.querySelector<HTMLElement>('.ms-select__dropdown');
        const dropdownStyles = getComputedStyle(dropdown!);

        expect(host.classList.contains('ms-select-host--dropdown-top')).toBe(true);
        expect(dropdownStyles.top).toBe('auto');
        expect(dropdownStyles.bottom).toBe('calc(100% + 0.55rem)');
        expect(dropdownStyles.transformOrigin).toBe('bottom center');
    });

    it('opens above a trigger near the viewport bottom and follows scrolling', () => {
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const trigger = host.querySelector<HTMLButtonElement>('.ms-select__trigger')!;
        const bounds = vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
            top: window.innerHeight - 80,
            bottom: window.innerHeight - 28,
            height: 52,
        } as DOMRect);
        trigger.click();
        fixture.detectChanges();
        expect(host.classList.contains('ms-select-host--dropdown-top')).toBe(true);
        expect(fixture.componentInstance.dropdownMaxHeight()).toBe(256);
        bounds.mockReturnValue({ top: 24, bottom: 76, height: 52 } as DOMRect);
        window.dispatchEvent(new Event('scroll'));
        fixture.detectChanges();
        expect(host.classList.contains('ms-select-host--dropdown-top')).toBe(false);
        bounds.mockRestore();
    });

    it('limits menu height when neither side has room for a full dropdown', () => {
        fixture.detectChanges();
        const trigger = fixture.nativeElement.querySelector(
            '.ms-select__trigger',
        ) as HTMLButtonElement;
        const bounds = vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
            top: 80,
            bottom: window.innerHeight - 100,
            height: window.innerHeight - 180,
        } as DOMRect);
        trigger.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.resolvedDropdownPlacement()).toBe('bottom');
        expect(fixture.componentInstance.dropdownMaxHeight()).toBeGreaterThan(0);
        expect(fixture.componentInstance.dropdownMaxHeight()).toBeLessThan(100);
        bounds.mockRestore();
    });

    it('closes without throwing when a document click target is not a DOM node', () => {
        fixture.detectChanges();

        const component = fixture.componentInstance;
        const event = new Event('click');

        component.isOpen.set(true);
        Object.defineProperty(event, 'target', {
            value: new EventTarget(),
        });

        expect(() => component.onDocumentClick(event)).not.toThrow();
        expect(component.isOpen()).toBe(false);
    });
});
