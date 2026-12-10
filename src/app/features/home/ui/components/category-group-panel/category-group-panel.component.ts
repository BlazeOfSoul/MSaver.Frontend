import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
    signal,
} from '@angular/core';
import { Button } from '../../../../../shared/ui/button/button';
import { isDebtCategoryName } from '../../home-debt.utils';
import { CategoryBreakdownItem } from '../../home-page.models';

const PAGE_SIZE = 5;

@Component({
    selector: 'ms-category-group-panel',
    standalone: true,
    imports: [Button],
    templateUrl: './category-group-panel.component.html',
    styleUrls: [
        './category-group-panel.component.css',
        './category-group-panel.list.css',
        './category-group-panel.controls.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoryGroupPanelComponent {
    readonly listEditing = signal(false);
    readonly hasEditableCategories = computed(() =>
        this.categories().some((category) => this.canDeleteCategory(category)),
    );
    title = input.required<string>();
    addButtonTestId = input.required<string>();
    addButtonAriaLabel = input.required<string>();
    railAriaLabel = input.required<string>();
    emptyText = input.required<string>();
    categories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    totalCount = input<number | null>(null);
    filterText = input('');
    saving = input(false);

    readonly pageCount = computed(() => Math.ceil(this.categories().length / PAGE_SIZE));
    readonly page = linkedSignal<{ filter: string; pageCount: number }, number>({
        source: () => ({ filter: this.filterText(), pageCount: this.pageCount() }),
        computation: (current, previous) => {
            if (!previous || previous.source.filter !== current.filter) return 0;
            return Math.min(previous.value, Math.max(0, current.pageCount - 1));
        },
    });
    readonly firstIndex = computed(() => this.page() * PAGE_SIZE);
    readonly visibleCategories = computed(() =>
        this.categories().slice(this.firstIndex(), this.firstIndex() + PAGE_SIZE),
    );

    toggleEditing(): void {
        this.listEditing.update((editing) => !editing);
    }

    changePage(direction: -1 | 1): void {
        this.page.update((page) => Math.max(0, Math.min(this.pageCount() - 1, page + direction)));
    }

    add = output<void>();
    deleteCategory = output<string>();

    canDeleteCategory(category: CategoryBreakdownItem): boolean {
        return (
            !category.isSystem &&
            !category.debtBadgeLabel &&
            !isDebtCategoryName(category.name) &&
            !isDebtCategoryName(category.displayName)
        );
    }
}
