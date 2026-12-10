import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    input,
    output,
    viewChildren,
} from '@angular/core';

export interface SectionTabOption<T extends string> {
    readonly id: T;
    readonly label: string;
    readonly icon: string;
}

@Component({
    selector: 'ms-section-tabs',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'section-switcher', role: 'tablist' },
    templateUrl: './section-tabs.html',
    styleUrl: './section-tabs.css',
})
export class SectionTabsComponent<T extends string> {
    readonly options = input.required<ReadonlyArray<SectionTabOption<T>>>();
    readonly selected = input.required<T>();
    readonly prefix = input.required<string>();
    readonly selectedChange = output<T>();

    private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

    select(id: T): void {
        if (id !== this.selected()) this.selectedChange.emit(id);
    }

    handleKeydown(event: KeyboardEvent, index: number): void {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

        const options = this.options();
        let next: number;
        switch (event.key) {
            case 'ArrowRight':
            case 'ArrowDown':
                next = (index + 1) % options.length;
                break;
            case 'ArrowLeft':
            case 'ArrowUp':
                next = (index + options.length - 1) % options.length;
                break;
            case 'Home':
                next = 0;
                break;
            case 'End':
                next = options.length - 1;
                break;
            default:
                return;
        }
        event.preventDefault();
        this.select(options[next].id);
        this.buttons()[next].nativeElement.focus();
    }
}
