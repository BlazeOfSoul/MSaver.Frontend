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
import { finalize, Observable } from 'rxjs';
import { toFriendlyApiError } from '../../../../../core/api-error.utils';
import { Button } from '../../../../../shared/ui/button/button';
import { DialogShellComponent } from '../../../../../shared/ui/dialog-shell/dialog-shell';
import { InputComponent } from '../../../../../shared/ui/input/input';
import { SelectComponent } from '../../../../../shared/ui/select/select';
import { TransactionResponse } from '../../../data-access/home-api.models';
import { HomeApiService } from '../../../data-access/home-api.service';
import { parseInitialAccountBalance } from '../../home-amount.utils';
import { addMonths, monthLabel } from '../../home-date.utils';
import { formatMoney } from '../../home-formatters';
import { deviceTimeZone } from '../../tab-panels/planning-tab/planning-time.utils';
import { buildExpensePlans, PlanAccount, PlanCategory, PlanRow } from './expense-plan.model';

type Plan = ReturnType<typeof buildExpensePlans>[number];

@Component({
    selector: 'ms-expense-plan',
    imports: [FormsModule, Button, DialogShellComponent, InputComponent, SelectComponent],
    templateUrl: './expense-plan.component.html',
    styleUrls: [
        './expense-plan.component.css',
        './expense-plan.rows.css',
        './expense-plan.copy.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpensePlanComponent {
    private readonly api = inject(HomeApiService);
    private readonly destroyRef = inject(DestroyRef);
    readonly month = input.required<Date>();
    readonly accounts = input.required<readonly PlanAccount[]>();
    readonly accountId = input.required<string>();
    readonly categories = input.required<readonly PlanCategory[]>();
    readonly transactions = input.required<readonly TransactionResponse[]>();

    protected readonly money = formatMoney;
    protected readonly abs = Math.abs;
    protected readonly period = computed(() => monthLabel(this.month()));
    protected readonly title = computed(
        () => 'План на ' + this.month().toLocaleString('ru-RU', { month: 'long' }),
    );
    protected readonly previous = computed(() => addMonths(this.month(), -1));
    protected readonly copyLabel = computed(() => {
        const name = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' })
            .formatToParts(this.previous())
            .find((part) => part.type === 'month')?.value;
        return 'Скопировать из ' + name;
    });
    protected readonly previousPeriod = computed(() => monthLabel(this.previous()));
    protected readonly budgets = rxResource({
        params: () => this.month(),
        stream: ({ params }) =>
            this.api.getBudgets(params.getFullYear(), params.getMonth() + 1, deviceTimeZone()),
    });
    protected readonly plans = computed(() =>
        buildExpensePlans(
            this.accounts().filter(
                (account) => this.accountId() === 'all' || account.id === this.accountId(),
            ),
            this.categories(),
            this.transactions(),
            this.budgets.value()?.items ?? [],
            this.month(),
        ),
    );

    protected readonly editor = linkedSignal<{ plan: Plan; row: PlanRow | null } | null>(() => {
        this.month();
        this.accountId();
        return null;
    });
    protected readonly copying = linkedSignal<Plan | null>(() => {
        this.month();
        this.accountId();
        return null;
    });
    protected readonly previousBudgets = rxResource({
        params: () => (this.copying() ? this.previous() : undefined),
        stream: ({ params }) =>
            this.api.getBudgets(params.getFullYear(), params.getMonth() + 1, deviceTimeZone()),
    });
    protected readonly copyResult = linkedSignal<{
        id: string;
        selected: number;
        count: number;
    } | null>(() => {
        this.month();
        this.accountId();
        return null;
    });
    protected readonly hasPreviousPlan = computed(
        () =>
            this.previousBudgets.hasValue() &&
            this.previousBudgets
                .value()
                .items.some((item) => item.accountId === this.copying()?.account.id),
    );
    protected readonly choices = computed(() => {
        const plan = this.copying();
        if (!plan || !this.previousBudgets.hasValue()) return [];
        const available = new Set(plan.available.map((row) => row.category.id));
        return this.previousBudgets
            .value()
            .items.filter(
                (item) => item.accountId === plan.account.id && available.has(item.categoryId),
            );
    });
    protected readonly selected = linkedSignal(() => this.choices().map((item) => item.categoryId));
    protected readonly selection = computed(() =>
        this.choices().filter((item) => this.selected().includes(item.categoryId)),
    );
    protected readonly total = computed(() =>
        this.selection().reduce((sum, item) => sum + item.amount, 0),
    );

    protected startCopy(plan: Plan): void {
        this.error.set('');
        this.copying.set(plan);
    }

    protected toggle(id: string): void {
        this.selected.update((ids) =>
            ids.includes(id) ? ids.filter((key) => key !== id) : [...ids, id],
        );
        this.error.set('');
    }

    protected copy(): void {
        const plan = this.copying();
        if (this.saving() || !plan || !this.selection().length) return;
        const items = this.selection().map(({ categoryId, amount }) => ({ categoryId, amount }));
        this.persist(
            this.api.copyPreviousBudgets({
                accountId: plan.account.id,
                year: this.month().getFullYear(),
                month: this.month().getMonth() + 1,
                items,
            }),
            (count) => this.copyResult.set({ id: plan.account.id, selected: items.length, count }),
        );
    }

    protected readonly options = computed(() => {
        const plan = this.editor()?.plan;
        return plan
            ? plan.available.map(({ category }) => ({
                  value: category.id,
                  label: category.name,
                  color: category.color,
              }))
            : [];
    });
    protected readonly amount = signal('');
    protected readonly saving = signal(false);
    protected readonly error = signal('');
    protected readonly removing = signal(false);

    protected open(plan: Plan, row: PlanRow | null = null): void {
        this.editor.set({ plan, row });
        this.amount.set(String(row?.planned || row?.average || '').replace('.', ','));
        this.error.set('');
        this.removing.set(false);
    }

    protected selectCategory(plan: Plan, id: string): void {
        this.open(
            plan,
            plan.available.find((row) => row.category.id === id),
        );
    }

    protected useAverage(average: number): void {
        this.amount.set(String(average).replace('.', ','));
        this.error.set('');
    }

    protected close(): void {
        if (this.saving()) return;
        this.editor.set(null);
        this.copying.set(null);
    }

    protected save(): void {
        const editor = this.editor();
        if (!editor?.row || this.saving()) return;

        const account = editor.plan.account;
        const key = {
            year: this.month().getFullYear(),
            month: this.month().getMonth() + 1,
            accountId: account.id,
            categoryId: editor.row.category.id,
        };
        const { amount, error } = parseInitialAccountBalance(this.amount(), account.currencyCode);
        if (!this.removing() && (error || amount <= 0)) {
            this.error.set(error || 'Введите сумму больше нуля.');
            return;
        }

        const request = this.removing()
            ? this.api.deleteBudget(key)
            : this.api.upsertBudget({ ...key, amount, timeZoneId: deviceTimeZone() });
        this.persist(request);
    }

    private persist<T>(request: Observable<T>, onSaved?: (result: T) => void): void {
        this.copyResult.set(null);
        this.error.set('');
        this.saving.set(true);
        request
            .pipe(
                takeUntilDestroyed(this.destroyRef),
                finalize(() => this.saving.set(false)),
            )
            .subscribe({
                next: (result) => {
                    onSaved?.(result);
                    this.editor.set(null);
                    this.copying.set(null);
                    this.budgets.reload();
                },
                error: (err) =>
                    this.error.set(
                        toFriendlyApiError(err, 'Не удалось сохранить план. Попробуйте ещё раз.'),
                    ),
            });
    }
}
