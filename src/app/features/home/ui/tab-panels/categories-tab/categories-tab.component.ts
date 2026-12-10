import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    inject,
    OnDestroy,
    computed,
    effect,
    input,
    output,
    signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
    SectionTabsComponent,
    SectionTabOption,
} from '../../../../../shared/ui/section-tabs/section-tabs';
import { Button } from '../../../../../shared/ui/button/button';
import { InputComponent } from '../../../../../shared/ui/input/input';
import { MsSelectOption } from '../../../../../shared/ui/select/select';
import { CategoryGroupPanelComponent } from '../../components/category-group-panel/category-group-panel.component';
import { NameColorDialogComponent } from '../../components/name-color-dialog/name-color-dialog.component';
import { TagGroupCardComponent } from '../../components/tag-group-card/tag-group-card.component';
import { CategoryMoveDirection } from '../../home-category-order.utils';
import { CategoryBreakdownItem, TagGroupItem } from '../../home-page.models';
import { PlanningTabComponent } from '../planning-tab/planning-tab.component';

type CategoryDialogType = 'income' | 'expense';
type CategorySubtab = 'items' | 'order' | 'budgets';
type RecentlyMovedCategory = {
    id: string;
    direction: CategoryMoveDirection;
};
type CategoryDropEvent = {
    previousIndex: number;
    currentIndex: number;
    item: {
        data: CategoryBreakdownItem;
    };
};

@Component({
    selector: 'ms-categories-tab',
    standalone: true,
    imports: [
        ReactiveFormsModule,
        CdkDrag,
        CdkDragHandle,
        CdkDropList,
        CdkScrollable,
        Button,
        SectionTabsComponent,
        InputComponent,
        CategoryGroupPanelComponent,
        NameColorDialogComponent,
        TagGroupCardComponent,
        PlanningTabComponent,
    ],
    templateUrl: './categories-tab.component.html',
    styleUrls: [
        './categories-tab.component.css',
        './categories-tab.part-2.css',
        './categories-tab.part-3.css',
        './categories-tab.order-list.css',
        './categories-tab.order-editor.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoriesTabComponent implements OnDestroy {
    readonly openOrderType = signal<CategoryDialogType | null>(null);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private orderOpener: HTMLButtonElement | null = null;
    incomeCategories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    expenseCategories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    incomeCategoryOrderItems = input<ReadonlyArray<CategoryBreakdownItem> | null>(null);
    expenseCategoryOrderItems = input<ReadonlyArray<CategoryBreakdownItem> | null>(null);
    tagGroups = input.required<ReadonlyArray<TagGroupItem>>();
    newIncomeCategory = input.required<string>();
    newExpenseCategory = input.required<string>();
    newTagGroup = input.required<string>();
    newTagGroupColor = input.required<string>();
    newIncomeCategoryColor = input.required<string>();
    newExpenseCategoryColor = input.required<string>();
    categoryOptions = input.required<ReadonlyArray<MsSelectOption>>();
    searchControl = input.required<FormControl<string>>();
    saving = input(false);
    categoryCreateError = input('');
    categoryCreateRevision = input(0);
    tagCreateError = input('');
    tagCreateRevision = input(0);
    budgetMonth = input(new Date());
    budgetAccountOptions = input<ReadonlyArray<MsSelectOption>>([]);

    newIncomeCategoryChange = output<string>();
    newExpenseCategoryChange = output<string>();
    newTagGroupChange = output<string>();
    newTagGroupColorChange = output<string>();
    newIncomeCategoryColorChange = output<string>();
    newExpenseCategoryColorChange = output<string>();
    addIncomeCategory = output<void>();
    addExpenseCategory = output<void>();
    addTagGroup = output<void>();
    deleteCategory = output<string>();
    deleteTag = output<string>();
    assignCategoryToTag = output<{ tagId: string; categoryId: string }>();
    removeCategoryFromTag = output<{ tagId: string; categoryId: string }>();
    moveCategory = output<{ categoryId: string; direction: CategoryMoveDirection }>();
    reorderCategories = output<ReadonlyArray<string>>();
    resetCategoryOrder = output<void>();

    readonly subtabs: ReadonlyArray<SectionTabOption<CategorySubtab>> = [
        { id: 'items', label: 'Категории', icon: 'category' },
        { id: 'order', label: 'Порядок', icon: 'swap_vert' },
        { id: 'budgets', label: 'Бюджеты', icon: 'savings' },
    ];
    readonly activeSubtab = signal<CategorySubtab>('items');
    readonly isCategoryDialogOpen = signal(false);
    readonly isTagDialogOpen = signal(false);
    readonly categoryAttempted = signal(false);
    readonly tagAttempted = signal(false);
    readonly recentlyMovedCategory = signal<RecentlyMovedCategory | null>(null);
    readonly categoryDialogType = signal<CategoryDialogType>('income');
    readonly categoryDialogTitle = computed(() =>
        this.categoryDialogType() === 'income'
            ? 'Новая категория доходов'
            : 'Новая категория расходов',
    );
    readonly categoryDialogName = computed(() =>
        this.categoryDialogType() === 'income'
            ? this.newIncomeCategory()
            : this.newExpenseCategory(),
    );
    readonly categoryDialogColor = computed(() =>
        this.categoryDialogType() === 'income'
            ? this.newIncomeCategoryColor()
            : this.newExpenseCategoryColor(),
    );

    readonly tagDialogName = computed(() => this.newTagGroup());
    readonly tagDialogColor = computed(() => this.newTagGroupColor());
    readonly categoryOrderItems = computed(() => [
        ...(this.incomeCategoryOrderItems() ?? this.incomeCategories()),
        ...(this.expenseCategoryOrderItems() ?? this.expenseCategories()),
    ]);
    readonly categoryOrderSections = computed(() => [
        {
            id: 'income' as const,
            title: 'Доходы',
            emptyText: 'Категорий доходов пока нет.',
            items: this.incomeCategoryOrderItems() ?? this.incomeCategories(),
        },
        {
            id: 'expense' as const,
            title: 'Расходы',
            emptyText: 'Категорий расходов пока нет.',
            items: this.expenseCategoryOrderItems() ?? this.expenseCategories(),
        },
    ]);
    private movedTimeoutId: number | null = null;

    constructor() {
        effect(() => {
            if (this.categoryCreateRevision()) this.closeCategoryDialog();
        });
        effect(() => {
            if (this.tagCreateRevision()) this.closeTagDialog();
        });
    }

    ngOnDestroy(): void {
        this.clearMovedTimeout();
    }

    setActiveSubtab(tab: CategorySubtab): void {
        this.activeSubtab.set(tab);
        if (tab !== 'order') {
            this.openOrderType.set(null);
            this.orderOpener = null;
        }
    }

    expandOrder(type: CategoryDialogType, trigger: HTMLButtonElement): void {
        this.orderOpener = trigger;
        this.openOrderType.set(type);
        requestAnimationFrame(() => {
            if (this.openOrderType() !== type) return;
            this.host.nativeElement
                .querySelector<HTMLButtonElement>('[data-order-switch="' + type + '"]')
                ?.focus();
        });
    }

    selectOrderType(type: CategoryDialogType): void {
        this.openOrderType.set(type);
    }

    collapseOrder(): void {
        const opener = this.orderOpener;
        this.openOrderType.set(null);
        this.orderOpener = null;
        requestAnimationFrame(() => {
            if (this.openOrderType() !== null || !opener?.isConnected) return;
            for (const list of this.host.nativeElement.querySelectorAll<HTMLElement>(
                '.category-order-viewport',
            )) {
                list.scrollTop = 0;
            }
            opener.focus({ preventScroll: true });
            opener.scrollIntoView?.({ block: 'nearest' });
        });
    }

    openCategoryDialog(type: CategoryDialogType): void {
        this.categoryAttempted.set(false);
        this.categoryDialogType.set(type);
        this.isCategoryDialogOpen.set(true);
    }

    closeCategoryDialog(): void {
        this.isCategoryDialogOpen.set(false);
    }

    openTagDialog(): void {
        this.tagAttempted.set(false);
        this.isTagDialogOpen.set(true);
    }

    closeTagDialog(): void {
        this.isTagDialogOpen.set(false);
    }

    setCategoryDialogName(value: string): void {
        if (this.categoryDialogType() === 'income') {
            this.newIncomeCategoryChange.emit(value);
        } else {
            this.newExpenseCategoryChange.emit(value);
        }
    }

    setCategoryDialogColor(value: string): void {
        if (this.categoryDialogType() === 'income') {
            this.newIncomeCategoryColorChange.emit(value);
        } else {
            this.newExpenseCategoryColorChange.emit(value);
        }
    }

    setTagDialogName(value: string): void {
        this.newTagGroupChange.emit(value);
    }

    setTagDialogColor(value: string): void {
        this.newTagGroupColorChange.emit(value);
    }

    submitCategoryDialog(): void {
        if (!this.categoryDialogName().trim() || this.saving()) {
            return;
        }

        this.categoryAttempted.set(true);
        if (this.categoryDialogType() === 'income') {
            this.addIncomeCategory.emit();
        } else {
            this.addExpenseCategory.emit();
        }
    }

    submitTagDialog(): void {
        if (!this.tagDialogName().trim() || this.saving()) {
            return;
        }

        this.tagAttempted.set(true);
        this.addTagGroup.emit();
    }

    categoryOptionsForTag(group: TagGroupItem): ReadonlyArray<MsSelectOption> {
        const assignedIds = new Set(group.categories.map((category) => category.id));

        return this.categoryOptions().filter((option) => !assignedIds.has(option.value));
    }

    canMoveCategory(category: CategoryBreakdownItem, direction: CategoryMoveDirection): boolean {
        const sameTypeCategories = this.categoryOrderItems().filter(
            (item) => item.type === category.type,
        );
        const index = sameTypeCategories.findIndex((item) => item.id === category.id);
        const swapIndex = direction === 'up' ? index - 1 : index + 1;

        if (index < 0 || swapIndex < 0 || swapIndex >= sameTypeCategories.length) {
            return false;
        }

        return true;
    }

    moveCategoryFromOrder(categoryId: string, direction: CategoryMoveDirection): void {
        this.markCategoryMoved(categoryId, direction);
        this.moveCategory.emit({ categoryId, direction });
    }

    private markCategoryMoved(categoryId: string, direction: CategoryMoveDirection): void {
        this.recentlyMovedCategory.set({ id: categoryId, direction });
        this.clearMovedTimeout();
        this.movedTimeoutId = window.setTimeout(() => {
            this.movedTimeoutId = null;
            this.recentlyMovedCategory.set(null);
        }, 220);
    }

    dropCategoryOrder(event: CategoryDropEvent, items: ReadonlyArray<CategoryBreakdownItem>): void {
        if (this.saving()) {
            return;
        }

        if (event.previousIndex === event.currentIndex) {
            return;
        }

        const draggedCategory = event.item.data;

        if (
            !draggedCategory ||
            event.previousIndex < 0 ||
            event.currentIndex < 0 ||
            event.previousIndex >= items.length ||
            event.currentIndex >= items.length
        ) {
            return;
        }

        const direction: CategoryMoveDirection =
            event.previousIndex > event.currentIndex ? 'up' : 'down';
        const nextCategoryIds = this.reorderedCategoryIds(
            draggedCategory,
            items,
            event.previousIndex,
            event.currentIndex,
        );

        this.markCategoryMoved(draggedCategory.id, direction);
        this.reorderCategories.emit(nextCategoryIds);
    }

    reorderCategoryWithKeyboard(event: KeyboardEvent, category: CategoryBreakdownItem): void {
        if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            if (this.saving()) return;
            const items = this.categoryOrderSections().find(
                (section) => section.id === category.type,
            )?.items;
            if (!items) return;
            const from = items.findIndex((item) => item.id === category.id);
            const to = event.key === 'Home' ? 0 : items.length - 1;
            if (from >= 0 && from !== to) {
                this.markCategoryMoved(category.id, to < from ? 'up' : 'down');
                this.reorderCategories.emit(this.reorderedCategoryIds(category, items, from, to));
                this.followOrderHandle(event);
            }
            return;
        }
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
            return;
        }

        const direction: CategoryMoveDirection = event.key === 'ArrowUp' ? 'up' : 'down';

        if (this.saving() || !this.canMoveCategory(category, direction)) {
            return;
        }

        event.preventDefault();
        this.moveCategoryFromOrder(category.id, direction);
        this.followOrderHandle(event);
    }

    private followOrderHandle(event: KeyboardEvent): void {
        const handle = event.currentTarget;
        if (!(handle instanceof HTMLElement)) return;
        requestAnimationFrame(() => {
            const viewport = handle.closest<HTMLElement>('.category-order-viewport');
            const row = handle.closest<HTMLElement>('.ui-order-row');
            if (!viewport || !row || !handle.isConnected) return;
            if (document.activeElement !== handle && document.activeElement !== document.body)
                return;
            handle.focus({ preventScroll: true });
            const top = row.offsetTop;
            const bottom = top + row.offsetHeight;
            if (top < viewport.scrollTop) viewport.scrollTop = top;
            else if (bottom > viewport.scrollTop + viewport.clientHeight)
                viewport.scrollTop = bottom - viewport.clientHeight;
        });
    }

    movedClass(categoryId: string): string | null {
        const recentlyMoved = this.recentlyMovedCategory();

        if (!recentlyMoved || recentlyMoved.id !== categoryId) {
            return null;
        }

        return `category-order-row--move-${recentlyMoved.direction}`;
    }

    private reorderedCategoryIds(
        draggedCategory: CategoryBreakdownItem,
        sameTypeCategories: ReadonlyArray<CategoryBreakdownItem>,
        fromIndex: number,
        toIndex: number,
    ): string[] {
        const nextSameTypeCategories = [...sameTypeCategories];
        moveItemInArray(nextSameTypeCategories, fromIndex, toIndex);

        let typeIndex = 0;

        return this.categoryOrderItems().map((category) => {
            if (category.type !== draggedCategory.type) {
                return category.id;
            }

            const nextCategoryId = nextSameTypeCategories[typeIndex]?.id ?? category.id;
            typeIndex += 1;

            return nextCategoryId;
        });
    }

    private clearMovedTimeout(): void {
        if (this.movedTimeoutId === null) {
            return;
        }

        window.clearTimeout(this.movedTimeoutId);
        this.movedTimeoutId = null;
    }
}
