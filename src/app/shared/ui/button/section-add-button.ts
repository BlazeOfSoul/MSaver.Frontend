import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from './button';

@Component({
    selector: 'ms-section-add-button',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [Button],
    template: `
        <ms-button
            appearance="icon"
            variant="primary"
            size="lg"
            [attr.data-testid]="testId()"
            [attr.aria-label]="label()"
            [attr.title]="label()"
            [disabled]="disabled()"
            (onClick)="add.emit()"
        >
            <span class="material-symbols-outlined" aria-hidden="true">add</span>
        </ms-button>
    `,
    styles: `
        :host {
            display: flex;
            flex: none;
        }
        :host ms-button.ms-btn-icon {
            width: var(--section-add-size);
            height: var(--section-add-size);
            min-width: var(--section-add-size);
            min-height: var(--section-add-size);
            padding: 0;
        }
    `,
})
export class SectionAddButton {
    readonly label = input.required<string>();
    readonly testId = input<string | null>(null);
    readonly disabled = input(false);
    readonly add = output<void>();
}
