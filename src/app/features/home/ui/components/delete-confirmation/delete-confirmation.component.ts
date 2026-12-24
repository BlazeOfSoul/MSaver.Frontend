import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Button } from '../../../../../shared/ui/button/button';
import { DialogShellComponent } from '../../../../../shared/ui/dialog-shell/dialog-shell';

@Component({
    selector: 'ms-delete-confirmation',
    imports: [DialogShellComponent, Button],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ms-dialog-shell (closed)="close()">
            <section
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-title"
                aria-describedby="delete-description"
            >
                <h2 id="delete-title">{{ title() }}</h2>
                <p id="delete-description">{{ description() }}</p>
                @if (error()) {
                    <p role="alert">{{ error() }}</p>
                }
                <footer>
                    <ms-button
                        variant="neutral"
                        appearance="ghost"
                        autofocus
                        [disabled]="saving()"
                        (onClick)="close()"
                        >Отмена</ms-button
                    >
                    <ms-button variant="danger" [loading]="saving()" (onClick)="confirmed.emit()">
                        {{ confirmLabel() }}
                    </ms-button>
                </footer>
            </section>
        </ms-dialog-shell>
    `,
    styles: `
        :host {
            display: contents;
        }
        section {
            display: grid;
            gap: 1rem;
            width: min(100%, 27rem);
            max-height: 92dvh;
            overflow: auto;
            padding: 1.25rem;
            border: 1px solid var(--color-ms-border);
            border-radius: 1rem;
            background: var(--color-ms-surface-raised);
            color: var(--color-ms-light);
            box-shadow: var(--shadow-ms-surface-hover);
            overflow-wrap: anywhere;
        }
        h2 {
            margin: 0;
            font-size: 1.15rem;
            line-height: 1.35;
        }
        p {
            margin: 0;
            line-height: 1.5;
            color: var(--color-ms-light-dark);
            font-size: 0.94rem;
        }
        p[role='alert'] {
            color: var(--color-ms-danger);
        }
        footer {
            display: flex;
            flex-wrap: wrap;
            gap: 0.6rem;
        }
        ms-button {
            flex: 1 1 auto;
        }
    `,
})
export class DeleteConfirmationComponent {
    readonly title = input.required<string>();
    readonly description = input.required<string>();
    readonly confirmLabel = input('Удалить');
    readonly saving = input(false);
    readonly error = input('');
    readonly closed = output<void>();
    readonly confirmed = output<void>();

    close(): void {
        if (!this.saving()) this.closed.emit();
    }
}
