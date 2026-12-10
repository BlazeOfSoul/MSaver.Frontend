import {
    AfterViewInit,
    ChangeDetectionStrategy,
    Component,
    computed,
    ElementRef,
    OnDestroy,
    ViewChild,
    effect,
    input,
    inject,
    output,
} from '@angular/core';
import {
    ArcElement,
    BarController,
    BarElement,
    CategoryScale,
    Chart,
    DoughnutController,
    Filler,
    Legend,
    LineController,
    LineElement,
    PointElement,
    Tooltip,
    LinearScale,
} from 'chart.js';
import {
    buildChartConfiguration,
    readChartThemeColors,
    resolveChartLegendColor,
    formatChartValue,
} from './chart-card.config';
import { HomeChartDataset, HomeChartType } from '../../home-page.models';
import { ThemeService } from '../../../../../shared/theme/theme.service';
import { buildDoughnutBreakdown } from './doughnut-breakdown';
import { ChartBreakdownComponent } from './chart-breakdown.component';

Chart.register(
    BarController,
    BarElement,
    LineController,
    LineElement,
    PointElement,
    DoughnutController,
    ArcElement,
    CategoryScale,
    LinearScale,
    Tooltip,
    Legend,
    Filler,
);

@Component({
    selector: 'ms-chart-card',
    standalone: true,
    imports: [ChartBreakdownComponent],
    templateUrl: './chart-card.component.html',
    styleUrl: './chart-card.component.css',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartCardComponent implements AfterViewInit, OnDestroy {
    private readonly theme = inject(ThemeService);
    @ViewChild('canvas') private canvasRef?: ElementRef<HTMLCanvasElement>;

    type = input<HomeChartType>('bar');
    title = input.required<string>();
    subtitle = input.required<string>();
    labels = input<ReadonlyArray<string>>([]);
    datasets = input<ReadonlyArray<HomeChartDataset>>([]);
    height = input<number>(240);
    horizontal = input(false);
    stacked = input(false);
    selectablePoints = input(false);
    showLegend = input(true);
    unit = input('');
    showValues = input(false);
    embedded = input(false);
    requireNonzero = input(false);
    itemLabel = input('категории');
    pointSelected = output<number>();
    readonly breakdown = computed(() => buildDoughnutBreakdown(this.labels(), this.datasets()));
    readonly chartData = computed(() => {
        if (this.type() !== 'doughnut' || this.datasets().length !== 1) {
            return { labels: this.labels(), datasets: this.datasets() };
        }
        const slices = this.breakdown().slices;
        return {
            labels: slices.map((item) => item.label),
            datasets: [
                {
                    ...this.datasets()[0],
                    data: slices.map((item) => item.value),
                    colors: slices.map((item) => item.color),
                },
            ],
        };
    });
    formatValue(value: number): string {
        return formatChartValue(value, this.unit());
    }

    private chart: Chart<HomeChartType, number[], string> | null = null;
    private isViewReady = false;

    constructor() {
        effect(() => {
            this.type();
            this.labels();
            this.datasets();
            this.height();
            this.horizontal();
            this.stacked();
            this.selectablePoints();
            this.showLegend();
            this.unit();
            this.requireNonzero();
            this.theme.resolved();

            if (this.isViewReady) {
                this.renderChart();
            }
        });
    }

    get hasData(): boolean {
        const skipZero = this.type() === 'doughnut' || this.requireNonzero();
        return this.datasets().some((dataset) =>
            dataset.data.some((value) => Number.isFinite(value) && (!skipZero || value !== 0)),
        );
    }

    ngAfterViewInit(): void {
        this.isViewReady = true;
        this.renderChart();
    }

    ngOnDestroy(): void {
        this.chart?.destroy();
    }

    private renderChart(): void {
        const canvas = this.canvasRef?.nativeElement;

        if (!canvas) {
            return;
        }

        this.chart?.destroy();
        this.chart = null;
        if (!this.hasData) return;

        this.chart = new Chart(
            canvas,
            buildChartConfiguration({
                type: this.type(),
                labels: this.chartData().labels,
                datasets: this.chartData().datasets,
                themeColors: readChartThemeColors(),
                horizontal: this.horizontal(),
                stacked: this.stacked(),
                showLegend: this.showLegend(),
                onPointSelected: this.selectablePoints()
                    ? (index) => this.pointSelected.emit(index)
                    : undefined,
                unit: this.unit(),
            }),
        );
    }

    legendColor(index: number): string {
        return resolveChartLegendColor(index, this.datasets());
    }
}
