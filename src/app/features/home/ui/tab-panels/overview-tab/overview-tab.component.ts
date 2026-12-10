import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { SectionTabsComponent } from '../../../../../shared/ui/section-tabs/section-tabs';
import { MsSelectOption } from '../../../../../shared/ui/select/select';
import { TransactionJournalComponent } from '../../components/transaction-journal/transaction-journal.component';
import {
    CategoryBreakdownItem,
    TransactionItem,
    TransactionPagination,
} from '../../home-page.models';
import { PlanningTabComponent } from '../planning-tab/planning-tab.component';

type TransactionSubtab = 'current' | 'planned';

@Component({
    selector: 'ms-overview-tab',
    standalone: true,
    imports: [SectionTabsComponent, TransactionJournalComponent, PlanningTabComponent],
    templateUrl: './overview-tab.component.html',
    styleUrls: ['./overview-tab.component.css'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverviewTabComponent {
    transactions = input.required<ReadonlyArray<TransactionItem>>();
    searchControl = input.required<FormControl<string>>();
    accountOptions = input.required<ReadonlyArray<MsSelectOption>>();
    selectedAccountId = input.required<string>();
    pageSize = input(25);
    pagination = input<TransactionPagination | null>(null);
    pageSizeOptions = input<ReadonlyArray<MsSelectOption>>([]);
    saving = input(false);
    planningMonth = input(new Date());
    planningAccountOptions = input<ReadonlyArray<MsSelectOption>>([]);
    planningExpenseCategories = input<ReadonlyArray<CategoryBreakdownItem>>([]);
    planningIncomeCategories = input<ReadonlyArray<CategoryBreakdownItem>>([]);

    editTransaction = output<TransactionItem>();
    deleteTransaction = output<string>();
    accountChange = output<string>();
    pageSizeChange = output<number>();
    pageChange = output<number>();
    transactionsChanged = output<void>();

    readonly tabs = [
        { id: 'current', label: 'Текущие', icon: 'receipt_long' },
        { id: 'planned', label: 'Плановые', icon: 'event_repeat' },
    ] as const;
    readonly activeSubtab = signal<TransactionSubtab>('current');

    setActiveSubtab(tab: TransactionSubtab): void {
        this.activeSubtab.set(tab);
    }
}
