import {
    ChangeDetectionStrategy,
    Component,
    contentChildren,
    effect,
    ElementRef,
    inject,
    input,
    linkedSignal,
    output,
    Renderer2,
    signal,
    viewChild,
} from '@angular/core';
import { shouldOpenRowActionsAbove } from './row-actions-position';

@Component({
    selector: 'button[msRowAction]',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        type: 'button',
        '[disabled]': 'menu.disabled()',
        '(click)': 'select()',
    },
    template: `
        <span class="material-symbols-outlined" aria-hidden="true">{{ icon() }}</span>
        <ng-content />
    `,
    styleUrl: './row-action.css',
})
export class RowAction {
    protected readonly menu = inject(RowActions);
    readonly icon = input.required<string>({ alias: 'msRowAction' });
    readonly selected = output<HTMLButtonElement>();

    protected select(): void {
        if (!this.menu.disabled()) this.selected.emit(this.menu.close());
    }
}

@Component({
    selector: 'ms-row-actions',
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './row-actions.html',
    styleUrl: './row-actions.css',
    host: {
        '[class.is-open]': 'opened()',
        '(focusout)': 'onBlur($event)',
        '(keydown.escape)': 'onEscape($event)',
    },
})
export class RowActions {
    readonly label = input.required<string>();
    readonly menuId = input.required<string>();
    readonly triggerTestId = input<string | null>(null);
    readonly disabled = input(false);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly renderer = inject(Renderer2);
    private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
    private readonly actions = contentChildren(RowAction);
    protected readonly above = signal(false);
    protected readonly opened = linkedSignal(() => {
        this.menuId();
        this.disabled();
        return false;
    });

    constructor() {
        effect((cleanup) => {
            if (!this.opened()) return;
            cleanup(
                this.renderer.listen('document', 'click', (event: MouseEvent) => {
                    if (!this.host.nativeElement.contains(event.target as Node))
                        this.opened.set(false);
                }),
            );
        });
    }

    protected toggle(): void {
        if (!this.opened()) {
            this.above.set(
                shouldOpenRowActionsAbove(this.trigger().nativeElement, this.actions().length),
            );
        }
        this.opened.update((open) => !open);
    }

    protected onBlur(event: FocusEvent): void {
        if (!this.host.nativeElement.contains(event.relatedTarget as Node | null))
            this.opened.set(false);
    }

    protected onEscape(event: Event): void {
        if (!this.opened()) return;
        event.stopPropagation();
        this.close();
    }

    close(): HTMLButtonElement {
        this.opened.set(false);
        const button = this.trigger().nativeElement;
        button.focus();
        return button;
    }
}
