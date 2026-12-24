import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import {
    ChangeDetectionStrategy,
    Component,
    OnDestroy,
    computed,
    effect,
    input,
    output,
    signal,
} from '@angular/core';
import { DeleteConfirmationComponent } from '../../components/delete-confirmation/delete-confirmation.component';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import {
    SectionTabsComponent,
    SectionTabOption,
} from '../../../../../shared/ui/section-tabs/section-tabs';
import { Button } from '../../../../../shared/ui/button/button';
import { SectionAddButton } from '../../../../../shared/ui/button/section-add-button';
import { InputComponent } from '../../../../../shared/ui/input/input';
import { MsSelectOption } from '../../../../../shared/ui/select/select';
import { CategoryGroupPanelComponent } from '../../components/category-group-panel/category-group-panel.component';
import { NameColorDialogComponent } from '../../components/name-color-dialog/name-color-dialog.component';
import { TagGroupCardComponent } from '../../components/tag-group-card/tag-group-card.component';
import { CategoryMoveDirection } from '../../home-category-order.utils';
import { CategoryBreakdownItem, CategoryEdit, TagGroupItem } from '../../home-page.models';

type CategoryType = CategoryBreakdownItem['type'];
type CategorySubtab = 'items' | 'order';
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
        DeleteConfirmationComponent,
        ReactiveFormsModule,
        CdkDrag,
        CdkDragHandle,
        CdkDropList,
        Button,
        SectionAddButton,
        SectionTabsComponent,
        InputComponent,
        CategoryGroupPanelComponent,
        NameColorDialogComponent,
        TagGroupCardComponent,
    ],
    templateUrl: './categories-tab.component.html',
    styleUrls: ['./categories-tab.component.css', './categories-tab.order-list.css'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoriesTabComponent implements OnDestroy {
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
    categorySaveError = input('');
    categorySaveRevision = input(0);
    tagCreateError = input('');
    tagCreateRevision = input(0);

    newIncomeCategoryChange = output<string>();
    newExpenseCategoryChange = output<string>();
    newTagGroupChange = output<string>();
    newTagGroupColorChange = output<string>();
    newIncomeCategoryColorChange = output<string>();
    newExpenseCategoryColorChange = output<string>();
    addIncomeCategory = output<void>();
    addExpenseCategory = output<void>();
    addTagGroup = output<void>();
    updateCategory = output<CategoryEdit>();
    deleteCategory = output<string>();
    deleteTag = output<string>();
    assignCategoryToTag = output<{ tagId: string; categoryId: string }>();
    removeCategoryFromTag = output<{ tagId: string; categoryId: string }>();
    reorderCategories = output<ReadonlyArray<string>>();
    resetCategoryOrder = output<void>();

    readonly subtabs: ReadonlyArray<SectionTabOption<CategorySubtab>> = [
        { id: 'items', label: 'Категории', icon: 'category' },
        { id: 'order', label: 'Порядок', icon: 'swap_vert' },
    ];
    readonly activeSubtab = signal<CategorySubtab>('items');
    readonly isCategoryDialogOpen = signal(false);
    readonly isTagDialogOpen = signal(false);
    readonly categoryAttempted = signal(false);
    readonly tagAttempted = signal(false);
    readonly recentlyMovedCategory = signal<RecentlyMovedCategory | null>(null);
    readonly editingCategory = signal<CategoryEdit | null>(null);
    readonly pendingDeletion = signal<CategoryEdit | null>(null);
    readonly categoryDialogType = signal<CategoryType>('income');
    readonly categoryDialogTitle = computed(() =>
        this.editingCategory()
            ? 'Изменить категорию'
            : this.categoryDialogType() === 'income'
              ? 'Новая категория доходов'
              : 'Новая категория расходов',
    );
    readonly categoryDialogName = computed(
        () =>
            this.editingCategory()?.name ??
            (this.categoryDialogType() === 'income'
                ? this.newIncomeCategory()
                : this.newExpenseCategory()),
    );
    readonly categoryDialogColor = computed(
        () =>
            this.editingCategory()?.color ??
            (this.categoryDialogType() === 'income'
                ? this.newIncomeCategoryColor()
                : this.newExpenseCategoryColor()),
    );

    readonly tagDialogName = computed(() => this.newTagGroup());
    readonly tagDialogColor = computed(() => this.newTagGroupColor());
    readonly orderTypes: ReadonlyArray<SectionTabOption<CategoryType>> = [
        { id: 'income', label: 'Доходы', icon: 'south_west' },
        { id: 'expense', label: 'Расходы', icon: 'north_east' },
    ];
    readonly orderType = signal<CategoryType>('income');
    readonly orderGroups = computed(() => ({
        income: this.incomeCategoryOrderItems() ?? this.incomeCategories(),
        expense: this.expenseCategoryOrderItems() ?? this.expenseCategories(),
    }));
    readonly orderItems = computed(() => this.orderGroups()[this.orderType()]);
    private movedTimeoutId: number | null = null;

    constructor() {
        effect(() => {
            if (this.categorySaveRevision()) this.closeCategoryDialog();
        });
        effect(() => {
            if (this.tagCreateRevision()) this.closeTagDialog();
        });
    }

    ngOnDestroy(): void {
        this.clearMovedTimeout();
    }

    setActiveSubtab(tab: CategorySubtab): void {
        if (tab === 'order') this.orderType.set('income');
        this.activeSubtab.set(tab);
    }

    openCategoryDialog(type: CategoryType, category?: CategoryEdit): void {
        this.editingCategory.set(
            category ? { id: category.id, name: category.name, color: category.color } : null,
        );
        this.categoryAttempted.set(false);
        this.categoryDialogType.set(type);
        this.isCategoryDialogOpen.set(true);
    }

    closeCategoryDialog(): void {
        this.isCategoryDialogOpen.set(false);
        this.pendingDeletion.set(null);
    }

    askDelete(category: CategoryEdit): void {
        this.categoryAttempted.set(false);
        this.pendingDeletion.set(category);
    }

    confirmDelete(id: string): void {
        if (this.saving() || this.pendingDeletion()?.id !== id) return;
        this.categoryAttempted.set(true);
        this.deleteCategory.emit(id);
    }

    openTagDialog(): void {
        this.tagAttempted.set(false);
        this.isTagDialogOpen.set(true);
    }

    closeTagDialog(): void {
        this.isTagDialogOpen.set(false);
    }

    setCategoryDialogName(value: string): void {
        const draft = this.editingCategory();
        if (draft) {
            this.editingCategory.set({ ...draft, name: value });
        } else if (this.categoryDialogType() === 'income') {
            this.newIncomeCategoryChange.emit(value);
        } else {
            this.newExpenseCategoryChange.emit(value);
        }
    }

    setCategoryDialogColor(value: string): void {
        const draft = this.editingCategory();
        if (draft) {
            this.editingCategory.set({ ...draft, color: value });
        } else if (this.categoryDialogType() === 'income') {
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
        const draft = this.editingCategory();
        if (draft) {
            this.updateCategory.emit({ ...draft, name: draft.name.trim() });
        } else if (this.categoryDialogType() === 'income') {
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

    private markCategoryMoved(categoryId: string, direction: CategoryMoveDirection): void {
        this.recentlyMovedCategory.set({ id: categoryId, direction });
        this.clearMovedTimeout();
        this.movedTimeoutId = window.setTimeout(() => {
            this.movedTimeoutId = null;
            this.recentlyMovedCategory.set(null);
        }, 220);
    }

    dropCategoryOrder(event: CategoryDropEvent): void {
        if (event.item.data)
            this.moveOrderItem(event.item.data.id, event.previousIndex, event.currentIndex);
    }

    reorderCategoryWithKeyboard(event: KeyboardEvent, category: CategoryBreakdownItem): void {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const items = this.orderItems();
        const from = items.findIndex((item) => item.id === category.id);
        let to: number;
        switch (event.key) {
            case 'ArrowUp':
                to = from - 1;
                break;
            case 'ArrowDown':
                to = from + 1;
                break;
            case 'Home':
                to = 0;
                break;
            case 'End':
                to = items.length - 1;
                break;
            default:
                return;
        }
        event.preventDefault();
        if (!this.moveOrderItem(category.id, from, to)) return;

        const handle = event.currentTarget;
        if (!(handle instanceof HTMLElement)) return;
        requestAnimationFrame(() => {
            if (
                !handle.isConnected ||
                (document.activeElement !== handle && document.activeElement !== document.body)
            )
                return;
            handle.focus({ preventScroll: true });
            handle.scrollIntoView?.({ block: 'nearest' });
        });
    }

    private moveOrderItem(categoryId: string, from: number, to: number): boolean {
        const items = this.orderItems();
        if (this.saving() || from === to || items[from]?.id !== categoryId || !items[to])
            return false;

        const reordered = items.map((item) => item.id);
        moveItemInArray(reordered, from, to);
        const groups = this.orderGroups();
        const ids =
            this.orderType() === 'income'
                ? [...reordered, ...groups.expense.map((item) => item.id)]
                : [...groups.income.map((item) => item.id), ...reordered];
        this.markCategoryMoved(categoryId, to < from ? 'up' : 'down');
        this.reorderCategories.emit(ids);
        return true;
    }

    movedClass(categoryId: string): string | null {
        const recentlyMoved = this.recentlyMovedCategory();

        if (!recentlyMoved || recentlyMoved.id !== categoryId) {
            return null;
        }

        return `category-order-row--move-${recentlyMoved.direction}`;
    }

    private clearMovedTimeout(): void {
        if (this.movedTimeoutId === null) {
            return;
        }

        window.clearTimeout(this.movedTimeoutId);
        this.movedTimeoutId = null;
    }
}
