import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SectionTabsComponent } from './section-tabs';

@Component({
    standalone: true,
    imports: [SectionTabsComponent],
    template: `
        <ms-section-tabs
            aria-label="Первый раздел"
            prefix="one"
            [options]="tabs"
            [selected]="first()"
            (selectedChange)="first.set($event)"
        />
        <ms-section-tabs
            aria-label="Второй раздел"
            prefix="two"
            [options]="tabs"
            [selected]="second()"
            (selectedChange)="second.set($event)"
        />
    `,
})
class HostComponent {
    readonly tabs = [
        { id: 'a', label: 'Первая', icon: 'receipt_long' },
        { id: 'b', label: 'Вторая', icon: 'tag' },
        { id: 'c', label: 'Третья', icon: 'event_repeat' },
    ] as const;
    readonly first = signal<'a' | 'b' | 'c'>('a');
    readonly second = signal<'a' | 'b' | 'c'>('a');
}

describe('SectionTabsComponent', () => {
    let fixture: ComponentFixture<HostComponent>;
    let tabs: HTMLButtonElement[];

    function key(
        button: HTMLButtonElement,
        value: string,
        modifiers: KeyboardEventInit = {},
    ): KeyboardEvent {
        const event = new KeyboardEvent('keydown', { key: value, cancelable: true, ...modifiers });
        button.dispatchEvent(event);
        fixture.detectChanges();
        return event;
    }

    beforeEach(() => {
        TestBed.configureTestingModule({ imports: [HostComponent] });
        fixture = TestBed.createComponent(HostComponent);
        fixture.detectChanges();
        tabs = Array.from(
            fixture.nativeElement.querySelectorAll('[aria-label="Второй раздел"] > button'),
        );
    });

    it('labels each tab, links it to its panel, and keeps only the selection tabbable', () => {
        expect(tabs).toHaveLength(3);
        expect(tabs[0].parentElement?.getAttribute('role')).toBe('tablist');
        expect(tabs[0].getAttribute('role')).toBe('tab');
        expect(tabs[0].id).toBe('two-tab-a');
        expect(tabs[0].getAttribute('aria-controls')).toBe('two-panel-a');
        expect(tabs[0].dataset['testid']).toBe('two-subtab-a');
        expect(tabs[0].querySelector('[aria-hidden="true"]')).not.toBeNull();
        tabs[1].click();
        fixture.detectChanges();
        expect(fixture.componentInstance.second()).toBe('b');
        expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
        expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual([
            'false',
            'true',
            'false',
        ]);
    });

    it('wraps and moves focus within the right tablist, including Home and End', () => {
        for (const [from, value, to] of [
            [0, 'ArrowLeft', 2],
            [2, 'ArrowRight', 0],
            [0, 'ArrowDown', 1],
            [1, 'ArrowUp', 0],
            [0, 'End', 2],
            [2, 'Home', 0],
        ] as const) {
            expect(key(tabs[from], value).defaultPrevented).toBe(true);
            expect(document.activeElement).toBe(tabs[to]);
            expect(tabs[to].getAttribute('aria-selected')).toBe('true');
        }
        expect(fixture.componentInstance.first()).toBe('a');
    });

    it('leaves browser shortcuts and Tab navigation alone', () => {
        tabs[0].focus();
        for (const modifiers of [
            { altKey: true },
            { ctrlKey: true },
            { shiftKey: true },
            { metaKey: true },
        ]) {
            expect(key(tabs[0], 'ArrowRight', modifiers).defaultPrevented).toBe(false);
        }
        expect(key(tabs[0], 'Tab').defaultPrevented).toBe(false);
        expect(fixture.componentInstance.second()).toBe('a');
        expect(document.activeElement).toBe(tabs[0]);
    });
});
