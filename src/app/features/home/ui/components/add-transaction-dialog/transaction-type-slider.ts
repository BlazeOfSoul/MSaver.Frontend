import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TransactionDraft } from '../../home-page.models';

type OperationType = TransactionDraft['type'];

@Component({
    selector: 'ms-transaction-type-slider',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div
            #track
            class="type-track"
            role="radiogroup"
            aria-label="Тип операции"
            [attr.data-selected]="value()"
            [class.dragging]="progress() !== null"
            (pointerdown)="begin($event)"
            (pointermove)="move($event, track)"
            (pointerup)="end($event, track)"
            (pointercancel)="cancel($event)"
            (lostpointercapture)="cancel($event)"
            (keydown)="navigate($event, track)"
        >
            <i
                aria-hidden="true"
                class="type-thumb"
                [style.transform]="
                    progress() === null ? null : 'translateX(' + progress()! * 100 + '%)'
                "
            ></i>
            @for (option of choices; track option.value) {
                <button
                    type="button"
                    role="radio"
                    [attr.data-type]="option.value"
                    [attr.aria-checked]="value() === option.value"
                    [tabIndex]="value() === option.value ? 0 : -1"
                    [disabled]="disabled()"
                    (click)="activate($event, option.value)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
    styleUrl: './transaction-type-slider.css',
})
export class TransactionTypeSlider {
    readonly value = input.required<OperationType>();
    readonly disabled = input(false);
    readonly valueChange = output<OperationType>();
    readonly progress = signal<number | null>(null);
    readonly choices = [
        { value: 'income', label: 'Доход' },
        { value: 'expense', label: 'Расход' },
    ] as const;
    private gesture: { id: number; x: number; y: number; origin: number } | null = null;
    private suppressClick = false;

    begin(event: PointerEvent): void {
        if (!event.isPrimary || event.button !== 0 || this.disabled()) return;
        this.suppressClick = false;
        this.gesture = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            origin: this.value() === 'expense' ? 1 : 0,
        };
    }

    move(event: PointerEvent, track: HTMLElement): void {
        const start = this.gesture;
        if (start?.id !== event.pointerId) return;
        if (!event.buttons) {
            this.cancel(event);
            return;
        }
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (this.progress() === null) {
            if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 7) {
                this.gesture = null;
                return;
            }
            if (Math.abs(dx) < 7 || Math.abs(dx) <= Math.abs(dy)) return;
            track.setPointerCapture(event.pointerId);
        }
        this.progress.set(Math.max(0, Math.min(1, start.origin + dx / (track.clientWidth / 2))));
    }

    end(event: PointerEvent, track: HTMLElement): void {
        const start = this.gesture;
        if (start?.id !== event.pointerId) return;
        const dragged = this.progress() !== null;
        this.gesture = null;
        this.progress.set(null);
        if (!dragged) return;
        this.suppressClick = true;
        const movement = event.clientX - start.x;
        if (!this.disabled() && Math.abs(movement) >= Math.min(34, track.clientWidth * 0.12)) {
            this.select(movement > 0 ? 'expense' : 'income', track);
        }
    }

    cancel(event: PointerEvent): void {
        if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
        if (this.gesture?.id !== event.pointerId) return;
        this.gesture = null;
        this.progress.set(null);
    }

    activate(event: MouseEvent, type: OperationType): void {
        if (
            !this.disabled() &&
            !(event.detail > 0 && this.suppressClick) &&
            type !== this.value()
        ) {
            this.valueChange.emit(type);
        }
    }

    navigate(event: KeyboardEvent, track: HTMLElement): void {
        if (this.disabled()) return;
        let next: OperationType;
        switch (event.key) {
            case 'Home':
                next = 'income';
                break;
            case 'End':
                next = 'expense';
                break;
            case 'ArrowLeft':
            case 'ArrowRight':
            case 'ArrowUp':
            case 'ArrowDown':
                next = this.value() === 'income' ? 'expense' : 'income';
                break;
            default:
                return;
        }
        event.preventDefault();
        this.select(next, track);
    }

    private select(type: OperationType, track: HTMLElement): void {
        if (type !== this.value()) this.valueChange.emit(type);
        track
            .querySelector<HTMLButtonElement>('[data-type="' + type + '"]')
            ?.focus({ preventScroll: true });
    }
}
