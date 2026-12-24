import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RowActions, RowAction } from './row-actions';

@Component({
    imports: [RowActions, RowAction],
    template: `
        @for (id of ['one', 'two']; track id) {
            <ms-row-actions [menuId]="id" [label]="'Действия ' + id" [disabled]="saving()">
                <button msRowAction="edit" (selected)="edit(id, $event)">Изменить</button>
                <button msRowAction="delete" class="row-actions-destructive">Удалить</button>
            </ms-row-actions>
        }
    `,
})
class Host {
    readonly saving = signal(false);
    readonly edit = vi.fn();
}

describe('RowActions', () => {
    function setup() {
        const fixture = TestBed.createComponent(Host);
        fixture.detectChanges();
        const host = fixture.nativeElement as HTMLElement;
        const triggers = host.querySelectorAll<HTMLButtonElement>('.row-actions-trigger');
        const menu = () => host.querySelector<HTMLElement>('[role="group"]');
        const click = (button: HTMLElement) => {
            button.click();
            fixture.detectChanges();
        };
        return { fixture, triggers, menu, click };
    }

    it('opens one menu at a time and returns focus to the correct trigger', () => {
        const { fixture, triggers, menu, click } = setup();
        click(triggers[0]);
        expect(menu()?.id).toBe('one');
        click(triggers[1]);
        expect(triggers[0].getAttribute('aria-expanded')).toBe('false');
        expect(menu()?.id).toBe('two');
        expect(triggers[1].getAttribute('aria-controls')).toBe('two');
        click(menu()!.querySelector('button')!);
        expect(fixture.componentInstance.edit).toHaveBeenCalledExactlyOnceWith('two', triggers[1]);
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(triggers[1]);
    });

    it('dismisses outside clicks and cannot run actions while saving', () => {
        const { fixture, triggers, menu, click } = setup();
        click(triggers[0]);
        click(document.body);
        expect(menu()).toBeNull();
        click(triggers[0]);
        fixture.componentInstance.saving.set(true);
        fixture.detectChanges();
        expect(menu()).toBeNull();
        expect(triggers[0].disabled).toBe(true);
        click(triggers[0]);
        expect(menu()).toBeNull();
        expect(fixture.componentInstance.edit).not.toHaveBeenCalled();
    });
});
