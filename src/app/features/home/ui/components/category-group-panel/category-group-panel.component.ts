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

    readonly expanded = signal(false);
    readonly previewSize = 2;
    readonly pageSize = 5;
    private readonly requestedPage = linkedSignal({
        source: () => this.filterText(),
        computation: () => 0,
    });
    readonly pageCount = computed(() => Math.ceil(this.categories().length / this.pageSize));
    readonly page = computed(() =>
        Math.min(this.requestedPage(), Math.max(0, this.pageCount() - 1)),
    );
    readonly firstIndex = computed(() => (this.expanded() ? this.page() * this.pageSize : 0));
    readonly visibleCategories = computed(() => {
        const categories = this.categories();
        const start = this.firstIndex();
        return categories.slice(
            start,
            start + (this.expanded() ? this.pageSize : this.previewSize),
        );
    });

    toggleExpanded(): void {
        this.expanded.update((expanded) => !expanded);
        this.requestedPage.set(0);
        if (!this.expanded()) this.listEditing.set(false);
    }

    toggleEditing(): void {
        this.listEditing.update((editing) => !editing);
        if (this.listEditing()) this.expanded.set(true);
    }

    changePage(direction: number): void {
        this.requestedPage.set(
            Math.max(0, Math.min(this.pageCount() - 1, this.page() + direction)),
        );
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
