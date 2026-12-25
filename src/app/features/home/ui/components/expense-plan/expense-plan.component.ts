import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    input,
    linkedSignal,
    signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { concat, finalize, Observable, of, tap, toArray } from 'rxjs';
import { toFriendlyApiError } from '../../../../../core/api-error.utils';
import { Button } from '../../../../../shared/ui/button/button';
import { DialogShellComponent } from '../../../../../shared/ui/dialog-shell/dialog-shell';
import { InputComponent } from '../../../../../shared/ui/input/input';
import { TransactionResponse } from '../../../data-access/home-api.models';
import { HomeApiService } from '../../../data-access/home-api.service';
import { loadAllPages } from '../../../data-access/home-data-loader';
import { parseInitialAccountBalance } from '../../home-amount.utils';
import { addMonths, compactMonthLabel, monthLabel, startOfMonth } from '../../home-date.utils';
import { formatDate, formatMoney, resolveCurrencyPrecision } from '../../home-formatters';
import { deviceTimeZone } from '../../tab-panels/planning-tab/planning-time.utils';
import {
    buildExpensePlan,
    PlanAccount,
    PlanCategory,
    planRate,
    PlanRow,
} from './expense-plan.model';

@Component({
    selector: 'ms-expense-plan',
    imports: [FormsModule, Button, DialogShellComponent, InputComponent],
    templateUrl: './expense-plan.component.html',
    styleUrls: [
        './expense-plan.component.css',
        './expense-plan.rows.css',
        './expense-plan.editor.css',
        './expense-plan.copy.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpensePlanComponent {
    private readonly api = inject(HomeApiService);
    private readonly destroyRef = inject(DestroyRef);
    readonly month = input.required<Date>();
    readonly accounts = input.required<readonly PlanAccount[]>();
    readonly currency = input.required<string>();
    readonly rates = input.required<ReadonlyMap<string, number>>();
    readonly categories = input.required<readonly PlanCategory[]>();
    readonly transactions = input.required<readonly TransactionResponse[]>();

    protected readonly abs = Math.abs;
    protected readonly min = Math.min;
    protected readonly date = formatDate;
    protected readonly shortMonth = compactMonthLabel;
    protected readonly period = computed(() => monthLabel(this.month()));
    protected readonly previous = computed(() => addMonths(this.month(), -1));
    protected readonly previousPeriod = computed(() => monthLabel(this.previous()));
    protected readonly budgets = rxResource({
        params: () => this.month(),
        stream: ({ params }) =>
            this.api.getBudgets(params.getFullYear(), params.getMonth() + 1, deviceTimeZone()),
    });
    // Reuse the dashboard's selected year and load the previous year once per year change.
    private readonly historyYear = computed(() => this.month().getFullYear() - 1);
    protected readonly prior = rxResource({
        params: this.historyYear,
        stream: ({ params: year }) => {
            const start = new Date(year, 0, 1);
            const end = new Date(year + 1, 0, 1);
            const current = startOfMonth(new Date());
            if (start >= current) return of<TransactionResponse[]>([]);
            const fromDate = start.toISOString();
            const toDate = (end < current ? end : current).toISOString();
            return loadAllPages((page) => this.api.getTransactions({ fromDate, toDate, page }));
        },
    });
    protected readonly plan = computed(() =>
        buildExpensePlan(
            this.categories(),
            [...(this.prior.value() ?? []), ...this.transactions()],
            this.budgets.value()?.items ?? [],
            this.month(),
            this.currency(),
            this.rates(),
        ),
    );

    protected readonly editor = linkedSignal<Date, PlanRow | null>({
        source: this.month,
        computation: () => null,
    });
    protected readonly copying = linkedSignal<Date, boolean>({
        source: this.month,
        computation: () => false,
    });
    protected readonly previousBudgets = rxResource({
        params: () => (this.copying() ? this.previous() : undefined),
        stream: ({ params }) =>
            this.api.getBudgets(params.getFullYear(), params.getMonth() + 1, deviceTimeZone()),
    });
    protected readonly copyResult = linkedSignal<Date, string | null>({
        source: this.month,
        computation: () => null,
    });
    protected readonly choices = computed(() => {
        if (!this.previousBudgets.hasValue()) return [];
        const available = this.plan()
            .rows.filter((row) => !row.limits.length)
            .map((row) => row.category);
        const previous = buildExpensePlan(
            available,
            [],
            this.previousBudgets.value().items,
            this.previous(),
            this.currency(),
            this.rates(),
        );
        return previous.rows.filter((row) => row.limits.length);
    });
    protected readonly selected = linkedSignal(() => this.choices().map((row) => row.category.id));
    protected readonly selection = computed(() =>
        this.choices().filter((row) => this.selected().includes(row.category.id)),
    );
    protected readonly total = computed(() =>
        this.selection().reduce((sum, row) => sum + row.planned, 0),
    );
    protected readonly amount = signal('');
    protected readonly saving = signal(false);
    protected readonly error = signal('');
    protected readonly removing = signal(false);

    protected money(value: number): string {
        return formatMoney(value, this.currency());
    }

    protected averagePeriod(row: PlanRow): string {
        const first = row.history[0]?.month;
        if (!first) return '';
        const year = first.getFullYear();
        if (row.history.length === 12) return year + ' год';
        const end = row.history[row.history.length - 1].month;
        const label = (date: Date) => date.toLocaleString('ru-RU', { month: 'long' });
        return (
            (row.history.length === 1 ? label(first) : label(first) + ' – ' + label(end)) +
            ' ' +
            year
        );
    }

    protected startCopy(): void {
        this.error.set('');
        this.copying.set(true);
    }

    protected toggle(id: string): void {
        this.selected.update((ids) =>
            ids.includes(id) ? ids.filter((key) => key !== id) : [...ids, id],
        );
        this.error.set('');
    }

    protected copy(): void {
        const rows = this.selection();
        if (this.saving() || !rows.length) return;
        const groups = new Map<string, { categoryId: string; amount: number }[]>();
        for (const { limits } of rows) {
            for (const { accountId, categoryId, amount } of limits) {
                const items = groups.get(accountId) ?? [];
                items.push({ categoryId, amount });
                groups.set(accountId, items);
            }
        }
        const requests = Array.from(groups, ([accountId, items]) =>
            this.api.copyPreviousBudgets({
                accountId,
                year: this.month().getFullYear(),
                month: this.month().getMonth() + 1,
                items,
            }),
        );
        this.persist(requests, (counts) => {
            const copied = counts.reduce((a, b) => a + b, 0);
            const expected = rows.reduce((sum, row) => sum + row.limits.length, 0);
            this.copyResult.set(
                copied === expected
                    ? 'Скопировано категорий — ' + rows.length + '.'
                    : 'План обновлён. Уже заданные суммы сохранены.',
            );
        });
    }

    protected open(row: PlanRow): void {
        this.editor.set(row);
        this.amount.set(String(row.planned || '').replace('.', ','));
        this.error.set('');
        this.removing.set(false);
    }

    protected useAverage(average: number): void {
        this.amount.set(String(average).replace('.', ','));
        this.error.set('');
    }

    protected close(): void {
        if (this.saving()) return;
        this.editor.set(null);
        this.copying.set(false);
    }

    protected save(): void {
        const row = this.editor();
        if (!row || this.saving()) return;
        const key = {
            year: this.month().getFullYear(),
            month: this.month().getMonth() + 1,
            categoryId: row.category.id,
        };
        const { amount, error } = parseInitialAccountBalance(this.amount(), this.currency());
        if (!this.removing() && (error || amount <= 0)) {
            this.error.set(error || 'Введите сумму больше нуля.');
            return;
        }

        // The current API still keys overrides by account. Store a single monthly override
        // in the application currency, reusing an existing record when possible.
        const requests: Observable<unknown>[] = [];
        let keepId: string | undefined;
        if (!this.removing()) {
            const candidates = this.accounts().filter((a) => a.currencyCode === this.currency());
            const exists = (account: PlanAccount) =>
                row.limits.some((b) => b.accountId === account.id);
            const account =
                candidates.find(exists) ??
                candidates.find((a) => a.isPrimary) ??
                candidates[0] ??
                this.accounts().find(exists) ??
                this.accounts().find((a) => a.isPrimary) ??
                this.accounts()[0];
            const rate =
                account &&
                planRate(account.currencyCode, account.id, this.currency(), this.rates());
            if (!rate) {
                this.error.set('Не удалось определить курс для сохранения плана.');
                return;
            }
            const value = Number(
                (amount / rate).toFixed(resolveCurrencyPrecision(account.currencyCode)),
            );
            if (!value) {
                this.error.set('Сумма слишком мала после пересчёта валюты.');
                return;
            }
            keepId = account.id;
            requests.push(
                this.api.upsertBudget({
                    ...key,
                    accountId: account.id,
                    amount: value,
                    timeZoneId: deviceTimeZone(),
                }),
            );
        }
        for (const { accountId } of row.limits) {
            if (accountId !== keepId) requests.push(this.api.deleteBudget({ ...key, accountId }));
        }
        if (requests.length) this.persist(requests);
    }

    private persist<T>(requests: Observable<T>[], onSaved?: (values: T[]) => void): void {
        this.copyResult.set(null);
        this.error.set('');
        this.saving.set(true);
        const month = this.month();
        let completed = 0;
        concat(...requests)
            .pipe(
                tap(() => completed++),
                toArray(),
                takeUntilDestroyed(this.destroyRef),
                finalize(() => this.saving.set(false)),
            )
            .subscribe({
                next: (values) => {
                    if (month !== this.month()) return;
                    onSaved?.(values);
                    this.editor.set(null);
                    this.copying.set(false);
                    this.budgets.reload();
                },
                error: (err) => {
                    if (month !== this.month()) return;
                    if (completed) {
                        this.budgets.reload();
                        this.error.set(
                            'План сохранён частично. Проверьте обновлённые суммы и повторите изменение.',
                        );
                        return;
                    }
                    this.error.set(
                        toFriendlyApiError(err, 'Не удалось сохранить план. Попробуйте ещё раз.'),
                    );
                },
            });
    }
}
