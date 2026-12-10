import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { Button } from '../../../../../../shared/ui/button/button';
import { TransactionItem } from '../../../home-page.models';

@Component({
    selector: 'tbody[ms-transaction-journal-rows]',
    standalone: true,
    imports: [Button],
    templateUrl: './transaction-journal-rows.component.html',
    styleUrls: [
        './transaction-journal-rows.component.css',
        './transaction-journal-rows.part-2.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransactionJournalRowsComponent {
    readonly expandedId = signal<string | null>(null);

    toggleDetails(id: string): void {
        this.expandedId.update((current) => (current === id ? null : id));
    }

    shortDate(dateTime: string): string {
        const numeric = dateTime.match(/^(\d{2}\.\d{2})\.\d{4},?\s*(\d{2}:\d{2})/);
        return numeric ? numeric[1] + ' · ' + numeric[2] : dateTime;
    }

    transactions = input.required<ReadonlyArray<TransactionItem>>();
    saving = input(false);

    editTransaction = output<TransactionItem>();
    deleteTransaction = output<string>();

    isTransactionEditable(transaction: TransactionItem): boolean {
        return !isTransferCategory(transaction.categoryType);
    }
}

function isTransferCategory(categoryType: TransactionItem['categoryType']): boolean {
    return categoryType === 'TransferIncome' || categoryType === 'TransferExpense';
}
