import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
} from '@angular/core';
import { SelectComponent } from '../../../../../shared/ui/select/select';
import { getYearMonths } from '../../home-date.utils';
import { formatMoney } from '../../home-formatters';
import { AnalyticsDailyExpenseAmount, AnalyticsDailyExpenses } from '../../home-page.models';
import { ChartCardComponent } from '../chart-card/chart-card.component';

const monthFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'long' });
const dayFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

@Component({
    selector: 'ms-analytics-daily-expenses',
    imports: [ChartCardComponent, SelectComponent],
    templateUrl: './analytics-daily-expenses.component.html',
    styleUrl: './analytics-daily-expenses.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalyticsDailyExpensesComponent {
    readonly expenses = input.required<AnalyticsDailyExpenses>();
    readonly currency = input('');
    readonly monthChange = output<number>();

    protected readonly monthOptions = computed(() =>
        getYearMonths(this.expenses().month).map((month) => ({
            value: String(month.getMonth()),
            label: monthFormatter.format(month),
        })),
    );
    protected readonly monthValue = computed(() => String(this.expenses().month.getMonth()));
    protected readonly dayOptions = computed(() =>
        this.expenses().days.map(({ number }) => ({
            value: String(number),
            label: dayFormatter.format(
                new Date(
                    this.expenses().month.getFullYear(),
                    this.expenses().month.getMonth(),
                    number,
                ),
            ),
        })),
    );
    protected readonly labels = computed(() =>
        this.expenses().days.map(({ number }) => String(number)),
    );
    protected readonly selectedDay = linkedSignal<number, string>({
        source: () => this.expenses().month.getTime(),
        computation: () => '',
    });
    protected readonly dayDetails = computed(
        () => this.expenses().days[Number(this.selectedDay()) - 1],
    );

    protected selectMonth(value: string): void {
        this.monthChange.emit(Number(value));
    }

    protected selectChartDay(index: number): void {
        this.selectedDay.set(String(this.expenses().days[index].number));
    }

    protected formatAmount(amount: AnalyticsDailyExpenseAmount): string {
        const values = [...amount.unconverted].map(([code, value]) => formatMoney(value, code));
        if (amount.total || !values.length) {
            values.unshift(formatMoney(amount.total, this.currency()));
        }
        return values.join(' + ');
    }
}
