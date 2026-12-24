import { RowActions, RowAction } from '../../../../../shared/ui/row-actions/row-actions';
import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize, Observable, timer } from 'rxjs';
import { PwaPushNotificationService } from '../../../../../core/push/pwa-push-notification.service';
import { DateTimePickerComponent } from '../../../../../shared/ui/date-time-picker/date-time-picker';
import { DialogShellComponent } from '../../../../../shared/ui/dialog-shell/dialog-shell';
import { parseMoneyInputAmount } from '../../../../../shared/utils/money-input.utils';
import { Button } from '../../../../../shared/ui/button/button';
import { InputComponent } from '../../../../../shared/ui/input/input';
import { MsSelectOption, SelectComponent } from '../../../../../shared/ui/select/select';
import {
    CreateRecurringTransactionRequest,
    RecurrenceFrequency,
    RecurringTransactionResponse,
} from '../../../data-access/home-api.models';
import { HomeApiService } from '../../../data-access/home-api.service';
import { CategoryBreakdownItem } from '../../home-page.models';
import { formatMoney } from '../../home-formatters';
import { deviceTimeZone, localInputToUtc, toLocalDateTimeInputValue } from './planning-time.utils';

type RecurringKind = 'expense' | 'income';

interface PendingConfirmation {
    title: string;
    message: string;
    confirmLabel: string;
    danger: boolean;
    action: () => void;
}

@Component({
    selector: 'ms-planning-tab',
    standalone: true,
    imports: [
        RowActions,
        RowAction,
        NgTemplateOutlet,
        ReactiveFormsModule,
        Button,
        DateTimePickerComponent,
        DialogShellComponent,
        InputComponent,
        SelectComponent,
    ],
    templateUrl: './planning-tab.component.html',
    styleUrls: [
        './planning-tab.component.css',
        './planning-tab.part-3.css',
        './planning-tab.part-4.css',
        './planning-tab.part-5.css',
        './planning-tab.part-6.css',
        './planning-tab.recurring-controls.css',
        './planning-tab.recurring-list.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlanningTabComponent {
    private confirmationTrigger: HTMLElement | null = null;
    private readonly monthDay = new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'short',
    });
    private readonly monthDayYear = new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
    private readonly hoursMinutes = new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
    });

    shortOccurrence(iso: string): string {
        const date = new Date(iso);
        const formatter =
            date.getFullYear() === new Date(this.currentTime()).getFullYear()
                ? this.monthDay
                : this.monthDayYear;
        return formatter.format(date);
    }

    occurrenceTime(iso: string): string {
        return this.hoursMinutes.format(new Date(iso));
    }

    readonly formShown = signal(false);
    toggleRecurringForm(): void {
        if (this.editingRecurring()) this.cancelRecurringEdit();
        else this.formShown.update((open) => !open);
        if (this.formShown()) this.focusRecurringForm();
    }

    private focusRecurringForm(): void {
        requestAnimationFrame(() => this.recurringForm()?.nativeElement.focus());
    }

    private static readonly CLOCK_REFRESH_INTERVAL_MS = 30_000;

    private readonly api = inject(HomeApiService);
    private readonly pushNotifications = inject(PwaPushNotificationService);
    private recurringRequestId = 0;

    embedded = input(false);
    accounts = input.required<ReadonlyArray<MsSelectOption>>();
    expenseCategories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    incomeCategories = input.required<ReadonlyArray<CategoryBreakdownItem>>();
    transactionsChanged = output<void>();

    readonly recurringTransactions = signal<ReadonlyArray<RecurringTransactionResponse>>([]);
    readonly recurringLoading = signal(false);
    readonly saving = signal(false);
    readonly message = signal('');
    readonly recurringDialogOpen = signal(false);
    readonly editingRecurring = signal<RecurringTransactionResponse | null>(null);
    private readonly recurringForm = viewChild<ElementRef<HTMLElement>>('recurringForm');
    readonly pendingConfirmation = signal<PendingConfirmation | null>(null);
    readonly currentTime = signal(Date.now());

    readonly recurringAccountId = signal('');
    readonly recurringCategoryId = signal('');
    readonly recurringKind = signal<RecurringKind>('expense');
    readonly recurringFrequency = signal<RecurrenceFrequency>('Monthly');
    readonly recurringNotificationsEnabled = signal(true);
    readonly recurringDateTime = signal(toLocalDateTimeInputValue(new Date()));
    readonly recurringDateTimeValid = signal(true);

    readonly recurringAmount = new FormControl('', { nonNullable: true });
    readonly recurringDescription = new FormControl('', { nonNullable: true });

    readonly expenseCategoryOptions = computed<ReadonlyArray<MsSelectOption>>(() =>
        this.expenseCategories().map((item) => ({
            value: item.id,
            label: item.name,
            color: item.color,
        })),
    );
    readonly incomeCategoryOptions = computed<ReadonlyArray<MsSelectOption>>(() =>
        this.incomeCategories().map((item) => ({
            value: item.id,
            label: item.name,
            color: item.color,
        })),
    );
    readonly recurringCategoryOptions = computed(() =>
        this.recurringKind() === 'expense'
            ? this.expenseCategoryOptions()
            : this.incomeCategoryOptions(),
    );
    readonly activeRecurringTransactions = computed(() =>
        this.recurringTransactions().filter((item) => item.isActive),
    );
    readonly nextRecurringTransaction = computed(() =>
        this.activeRecurringTransactions().reduce<RecurringTransactionResponse | null>(
            (next, item) =>
                !next ||
                new Date(item.nextOccurrenceAt).getTime() <
                    new Date(next.nextOccurrenceAt).getTime()
                    ? item
                    : next,
            null,
        ),
    );
    readonly dueRecurringCount = computed(
        () => this.activeRecurringTransactions().filter((item) => this.isDue(item)).length,
    );

    constructor() {
        effect((onCleanup) => {
            const clock = timer(0, PlanningTabComponent.CLOCK_REFRESH_INTERVAL_MS).subscribe(() =>
                this.currentTime.set(Date.now()),
            );
            onCleanup(() => clock.unsubscribe());
        });

        effect(() => {
            if (this.embedded()) this.recurringDialogOpen.set(false);
            this.loadRecurringTransactions();
        });
    }

    setRecurringAccount(value: string): void {
        this.recurringAccountId.set(value);
    }

    setRecurringKind(value: string): void {
        if (value !== 'expense' && value !== 'income') {
            return;
        }

        this.recurringKind.set(value);
        this.recurringCategoryId.set('');
    }

    setRecurringCategory(value: string): void {
        this.recurringCategoryId.set(value);
    }

    setRecurringFrequency(value: string): void {
        if (value === 'Weekly' || value === 'Monthly') {
            this.recurringFrequency.set(value);
        }
    }

    setRecurringDateTime(value: string): void {
        this.recurringDateTime.set(value);
        this.recurringDateTimeValid.set(localInputToUtc(value) !== null);
    }

    setRecurringDateTimeValidity(valid: boolean): void {
        this.recurringDateTimeValid.set(valid);
    }

    openRecurringPlanning(): void {
        this.recurringDialogOpen.set(true);
    }

    closeRecurringPlanning(): void {
        if (this.saving()) return;
        this.recurringDialogOpen.set(false);
        this.cancelRecurringEdit();
    }

    editRecurringTransaction(item: RecurringTransactionResponse): void {
        if (this.saving()) return;
        this.editingRecurring.set(item);
        this.recurringAccountId.set(item.accountId);
        this.recurringKind.set(item.amount < 0 ? 'expense' : 'income');
        this.recurringCategoryId.set(item.categoryId);
        this.recurringAmount.setValue(String(Math.abs(item.amount)));
        this.recurringDescription.setValue(item.description);
        this.recurringFrequency.set(item.frequency);
        this.recurringNotificationsEnabled.set(item.notificationsEnabled);
        this.recurringDateTime.set(toLocalDateTimeInputValue(new Date(item.nextOccurrenceAt)));
        this.recurringDateTimeValid.set(true);
        this.message.set('');
        this.formShown.set(true);
        this.focusRecurringForm();
    }

    cancelRecurringEdit(): void {
        if (this.saving()) return;
        this.formShown.set(false);
        this.editingRecurring.set(null);
        this.recurringAccountId.set('');
        this.recurringCategoryId.set('');
        this.recurringKind.set('expense');
        this.recurringAmount.setValue('');
        this.recurringDescription.setValue('');
        this.recurringFrequency.set('Monthly');
        this.recurringNotificationsEnabled.set(true);
        this.recurringDateTime.set(toLocalDateTimeInputValue(new Date()));
        this.recurringDateTimeValid.set(true);
        this.message.set('');
    }

    closeConfirmation(): void {
        this.pendingConfirmation.set(null);
        const trigger = this.confirmationTrigger;
        this.confirmationTrigger = null;
        if (trigger)
            requestAnimationFrame(() => {
                if (trigger.isConnected) trigger.focus();
            });
    }

    confirmPendingAction(): void {
        const confirmation = this.pendingConfirmation();
        if (!confirmation) {
            return;
        }

        this.pendingConfirmation.set(null);
        this.confirmationTrigger = null;
        confirmation.action();
    }

    async saveRecurringTransaction(): Promise<void> {
        if (this.saving()) return;
        const editing = this.editingRecurring();
        const amount = parseMoneyInputAmount(this.recurringAmount.value);
        const nextOccurrenceAt = this.recurringDateTimeValid()
            ? localInputToUtc(this.recurringDateTime())
            : null;
        const accountId = this.recurringAccountId();
        const categoryId = this.recurringCategoryId();

        if (
            !accountId ||
            !categoryId ||
            !nextOccurrenceAt ||
            !Number.isFinite(amount) ||
            amount <= 0
        ) {
            this.message.set('Заполните счёт, категорию, сумму и дату следующей операции.');
            return;
        }

        const scheduleChanged =
            !editing ||
            this.recurringDateTime() !==
                toLocalDateTimeInputValue(new Date(editing.nextOccurrenceAt));
        const payload: CreateRecurringTransactionRequest = {
            accountId,
            categoryId,
            amount: this.recurringKind() === 'expense' ? -amount : amount,
            description: this.recurringDescription.value,
            frequency: this.recurringFrequency(),
            nextOccurrenceAt: scheduleChanged ? nextOccurrenceAt : editing.nextOccurrenceAt,
            timeZoneId: scheduleChanged ? deviceTimeZone() : editing.timeZoneId,
            notificationsEnabled: this.recurringNotificationsEnabled(),
        };

        if (payload.notificationsEnabled && !editing?.notificationsEnabled) {
            this.saving.set(true);
            try {
                const status = await this.pushNotifications.enable();
                if (status !== 'enabled') {
                    this.message.set(this.notificationStatusMessage(status));
                    return;
                }
            } catch {
                this.message.set(this.notificationStatusMessage('failed'));
                return;
            } finally {
                this.saving.set(false);
            }
        }

        this.save(
            editing
                ? this.api.updateRecurringTransaction(editing.id, {
                      ...payload,
                      isActive: editing.isActive,
                      ...(scheduleChanged ? {} : { dayOfMonth: editing.dayOfMonth }),
                  })
                : this.api.createRecurringTransaction(payload),
            () => {
                this.editingRecurring.set(null);
                this.formShown.set(false);
                this.recurringAmount.setValue('');
                this.recurringDescription.setValue('');
                this.message.set(
                    editing ? 'Расписание обновлено.' : 'Повторяющаяся операция добавлена.',
                );
                this.loadRecurringTransactions();
            },
        );
    }

    completeRecurringTransaction(item: RecurringTransactionResponse): void {
        this.save(this.api.completeRecurringTransaction(item.id), () => {
            this.message.set('Операция подтверждена и добавлена в журнал.');
            this.loadRecurringTransactions();
            this.transactionsChanged.emit();
        });
    }

    skipRecurringTransaction(item: RecurringTransactionResponse): void {
        if (!this.isDue(item)) {
            return;
        }

        this.requestConfirmation(
            'Пропустить операцию?',
            `«${item.description || item.categoryName}» не будет добавлена в журнал. Расписание перейдёт к следующей дате.`,
            'Пропустить',
            false,
            () => {
                this.save(this.api.skipRecurringTransaction(item.id), () => {
                    this.message.set(
                        'Текущая операция пропущена. Расписание перенесено на следующую дату.',
                    );
                    this.loadRecurringTransactions();
                });
            },
        );
    }

    deleteRecurringTransaction(item: RecurringTransactionResponse, trigger?: HTMLElement): void {
        this.confirmationTrigger = trigger ?? null;
        this.requestConfirmation(
            `Удалить расписание «${item.description || item.categoryName}»?`,
            'Новые повторения прекратятся. Уже добавленные операции останутся в журнале.',
            'Удалить',
            true,
            () => {
                this.save(this.api.deleteRecurringTransaction(item.id), () => {
                    this.message.set('Расписание удалено.');
                    this.loadRecurringTransactions();
                });
            },
        );
    }

    formatAmount(value: number, currencyCode: string): string {
        return formatMoney(value, currencyCode);
    }

    formatOccurrence(value: string): string {
        return new Intl.DateTimeFormat('ru-RU', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(value));
    }

    isDue(item: RecurringTransactionResponse): boolean {
        return new Date(item.nextOccurrenceAt).getTime() <= this.currentTime();
    }

    private requestConfirmation(
        title: string,
        message: string,
        confirmLabel: string,
        danger: boolean,
        action: () => void,
    ): void {
        this.pendingConfirmation.set({
            title,
            message,
            confirmLabel,
            danger,
            action,
        });
    }

    private loadRecurringTransactions(): void {
        const requestId = ++this.recurringRequestId;
        this.recurringLoading.set(true);
        this.api
            .getRecurringTransactions()
            .pipe(
                finalize(() => {
                    if (requestId === this.recurringRequestId) {
                        this.recurringLoading.set(false);
                    }
                }),
            )
            .subscribe({
                next: (items) => {
                    if (requestId === this.recurringRequestId) {
                        this.recurringTransactions.set(items);
                    }
                },
                error: () => {
                    if (requestId === this.recurringRequestId) {
                        this.message.set(
                            'Не удалось загрузить повторяющиеся операции. Повторите попытку.',
                        );
                    }
                },
            });
    }

    private notificationStatusMessage(
        status: Awaited<ReturnType<PwaPushNotificationService['enable']>>,
    ): string {
        return {
            enabled: 'Уведомления включены для этого устройства.',
            denied: 'Уведомления заблокированы в настройках браузера.',
            unsupported: 'Этот браузер не поддерживает PWA-уведомления.',
            'not-configured': 'Push-ключи ещё не настроены на сервере.',
            failed: 'Не удалось включить уведомления. Повторите попытку.',
        }[status];
    }

    private save(source: Observable<unknown>, complete: () => void): void {
        this.saving.set(true);
        source.pipe(finalize(() => this.saving.set(false))).subscribe({
            next: complete,
            error: () => this.message.set('Не удалось сохранить изменения. Попробуйте ещё раз.'),
        });
    }
}
