import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    inject,
    signal,
} from '@angular/core';

export function isWinterSeason(date: Date): boolean {
    return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 14);
}

// Use the device's calendar, independent of the month selected in the journal.
export function winterSeason() {
    const active = signal(false);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
        let timer: number;
        const refresh = () => {
            const now = new Date();
            active.set(isWinterSeason(now));
            const midnight = new Date(now).setHours(24, 0, 0, 0);
            window.clearTimeout(timer);
            timer = window.setTimeout(refresh, midnight - now.getTime());
        };
        refresh();
        document.addEventListener('visibilitychange', refresh);
        destroyRef.onDestroy(() => {
            document.removeEventListener('visibilitychange', refresh);
            window.clearTimeout(timer);
        });
    });
    return active.asReadonly();
}

@Component({
    selector: 'ms-winter-decorations',
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrl: './winter-decorations.component.css',
    template: `
        <div class="garland">
            <span class="start"></span>
            <span class="star"></span>
            <span class="lights"></span>
            <span class="star extra"></span>
            <span class="lights extra"></span>
        </div>
        <div class="snow">
            @for (flake of flakes; track $index) {
                <i
                    [style.left.%]="flake.left"
                    [style.animation-duration.s]="flake.duration"
                    [style.animation-delay.s]="flake.delay"
                ></i>
            }
        </div>
    `,
})
export class WinterDecorationsComponent {
    // The second group adds snow in the wider margins on desktop.
    readonly flakes = [45, 93, 23, 4, 72, 51, 84, 63, 13, 9, 97, 56, 1, 21, 65, 99].map(
        (left, i) => ({
            left,
            duration: 14 + ((i * 7) % 10),
            delay: -((i * 5.3) % 14) - 1,
        }),
    );
}
