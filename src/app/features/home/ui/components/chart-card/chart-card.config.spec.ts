import {
    ArcElement,
    BarElement,
    BasicPlatform,
    Chart,
    ChartOptions,
    registerables,
} from 'chart.js';
import { MS_CATEGORY_COLORS } from '../../../../../shared/theme/theme-colors';
import { HomeChartType } from '../../home-page.models';
import { formatChartPercent } from './doughnut-percent-labels';
import {
    buildChartConfiguration,
    resolveChartLegendColor,
    truncateChartAxisLabel,
} from './chart-card.config';

const themeColors = {
    tooltipBackground: '#101010',
    tooltipTitle: '#ffffff',
    tooltipBody: '#eeeeee',
    tooltipBorder: '#333333',
    legendText: '#dddddd',
    axisText: '#cccccc',
    axisSubtleText: '#aaaaaa',
    gridLine: '#555555',
};

describe('chart-card config', () => {
    Chart.register(...registerables);

    it.each(['mousemove', 'click', 'touchstart'] as const)(
        'selects the top rounded cap rather than the sector underneath on %s',
        (type) => {
            const config = buildChartConfiguration({
                type: 'doughnut',
                labels: ['A', 'B', 'C', 'D'],
                datasets: [{ label: 'Expenses', data: [25, 25, 25, 25], color: '#23c78b' }],
                themeColors,
            });
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 240;
            const chart = new Chart<HomeChartType, number[], string>(canvas, {
                ...config,
                platform: BasicPlatform,
                options: { ...config.options, responsive: false },
            });
            try {
                const arc = chart.getDatasetMeta(0).data[1] as ArcElement;
                const radius = (arc.innerRadius + arc.outerRadius) / 2;
                const angle = arc.startAngle - 0.05;
                const point = {
                    x: arc.x + Math.cos(angle) * radius,
                    y: arc.y + Math.sin(angle) * radius,
                };
                expect(arc.inRange(point.x, point.y, false)).toBe(false);
                const event = Object.assign(new Event(type), { ...point, native: new Event(type) });
                const options = chart.options.interaction!;
                expect(
                    chart
                        .getElementsAtEventForMode(event, options.mode!, options, false)
                        .map((hit) => hit.index),
                ).toEqual([1]);
            } finally {
                chart.destroy();
            }
        },
    );

    it('keeps small shares visible without rounding them to zero', () => {
        expect(formatChartPercent(0.1, 100)).toBe('<1%');
        expect(formatChartPercent(25, 100)).toBe('25%');
        expect(formatChartPercent(-25, 100)).toBe('25%');
        expect(formatChartPercent(0, 0)).toBe('0%');
    });

    it('keeps rounded slices selectable, including a tiny slice next to a zero value', () => {
        const config = buildChartConfiguration({
            type: 'doughnut',
            labels: ['Main', 'Small', 'Empty', 'Other'],
            datasets: [{ label: 'Expenses', data: [90, 0.5, 0, 9.5], color: '#23c78b' }],
            themeColors,
        });
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const chart = new Chart<HomeChartType, number[], string>(canvas, {
            ...config,
            platform: BasicPlatform,
            options: { ...config.options, responsive: false },
        });
        try {
            const options = chart.options.interaction!;
            for (const index of [0, 1, 3]) {
                const arc = chart.getDatasetMeta(0).data[index] as ArcElement;
                const point = arc.getCenterPoint(false);
                const event = Object.assign(new Event('click'), {
                    ...point,
                    native: new Event('click'),
                });
                expect(
                    chart
                        .getElementsAtEventForMode(event, options.mode!, options, false)
                        .map((hit) => hit.index),
                ).toEqual([index]);
            }
        } finally {
            chart.destroy();
        }
    });

    it.each(['mousemove', 'click', 'touchstart'] as const)(
        'selects the actual doughnut slice on %s',
        (type) => {
            const config = buildChartConfiguration({
                type: 'doughnut',
                labels: ['Rent', 'Food', 'Travel', 'Other'],
                datasets: [{ label: 'Expenses', data: [25, 25, 25, 25], color: '#23c78b' }],
                themeColors,
            });
            const canvas = document.createElement('canvas');
            canvas.width = 500;
            canvas.height = 300;
            const chart = new Chart<HomeChartType, number[], string>(canvas, {
                ...config,
                platform: BasicPlatform,
                options: { ...config.options, responsive: false },
            });
            try {
                const options = chart.options.interaction!;
                for (const [index, arc] of chart.getDatasetMeta(0).data.entries()) {
                    const { x, y } = (arc as ArcElement).getCenterPoint(false);
                    const event = Object.assign(new Event(type), { x, y, native: new Event(type) });
                    const hits = chart.getElementsAtEventForMode(
                        event,
                        options.mode!,
                        options,
                        false,
                    );
                    expect(hits.map((hit) => hit.index)).toEqual([index]);
                }
            } finally {
                chart.destroy();
            }
        },
    );

    it('selects the horizontal account row across the plotting area, including negative balances', () => {
        const config = buildChartConfiguration({
            type: 'bar',
            horizontal: true,
            labels: ['Main', 'Savings', 'Credit'],
            datasets: [{ label: 'Balance', data: [20, 900, -100], color: '#23c78b' }],
            themeColors,
        });
        const canvas = document.createElement('canvas');
        canvas.width = 600;
        canvas.height = 300;
        const chart = new Chart<HomeChartType, number[], string>(canvas, {
            ...config,
            platform: BasicPlatform,
            options: { ...config.options, responsive: false },
        });
        try {
            const options = chart.options.interaction!;
            for (const [index, bar] of chart.getDatasetMeta(0).data.entries()) {
                const { y } = (bar as BarElement).getCenterPoint(false);
                const event = Object.assign(new Event('mousemove'), {
                    native: new Event('mousemove'),
                    x: chart.chartArea.right - 5,
                    y,
                });
                expect(
                    chart
                        .getElementsAtEventForMode(event, options.mode!, options, false)
                        .map((hit) => hit.index),
                ).toEqual([index]);
            }
        } finally {
            chart.destroy();
        }
    });

    it('resolves legend colors from dataset slice colors, series colors, and the shared palette', () => {
        expect(
            resolveChartLegendColor(1, [
                { label: 'First', data: [1, 2], color: '#111111', colors: ['#a', '#b'] },
                { label: 'Second', data: [3], color: '#222222' },
            ]),
        ).toBe('#b');
        expect(
            resolveChartLegendColor(1, [
                { label: 'First', data: [1, 2], color: '#111111' },
                { label: 'Second', data: [3], color: '#222222' },
            ]),
        ).toBe('#222222');
        expect(resolveChartLegendColor(2, [])).toBe(MS_CATEGORY_COLORS[2]);
    });

    it('builds doughnut configuration with per-slice colors and no cartesian scales', () => {
        const config = buildChartConfiguration({
            type: 'doughnut',
            labels: ['Rent', 'Food'],
            datasets: [
                {
                    label: 'Expenses',
                    data: [100, 50],
                    color: '#ff6f91',
                    colors: ['#111111', '#222222'],
                },
            ],
            themeColors,
        });

        expect(config.type).toBe('doughnut');
        expect(config.data.labels).toEqual(['Rent', 'Food']);
        expect(config.data.datasets[0].backgroundColor).toEqual(['#111111', '#222222']);
        expect(config.options?.plugins?.legend?.display).toBe(false);
        expect(config.options?.scales).toBeUndefined();
    });

    it('builds bar configuration with per-bar colors when a dataset provides them', () => {
        const config = buildChartConfiguration({
            type: 'bar',
            labels: ['Income', 'Expense'],
            datasets: [
                {
                    label: 'Cash flow',
                    data: [120, 75],
                    color: '#67a6c1',
                    colors: ['#23c78b', '#ff6f91'],
                },
            ],
            themeColors,
        });

        expect(config.data.datasets[0].backgroundColor).toEqual(['#23c78b', '#ff6f91']);
    });

    it('places categories for the same day inside one stacked bar', () => {
        const config = buildChartConfiguration({
            type: 'bar',
            stacked: true,
            labels: ['1', '2'],
            datasets: [
                { label: 'Еда', data: [25, 0], color: '#23c78b' },
                { label: 'Транспорт', data: [14, 5], color: '#4d8de2' },
            ],
            themeColors,
        });
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const chart = new Chart<HomeChartType, number[], string>(canvas, {
            ...config,
            platform: BasicPlatform,
            options: { ...config.options, responsive: false },
        });
        try {
            const food = chart.getDatasetMeta(0).data[0] as BarElement;
            const transport = chart.getDatasetMeta(1).data[0] as BarElement;
            const followingDay = chart.getDatasetMeta(1).data[1] as BarElement;

            expect(food.x).toBe(transport.x);
            expect(food.y).toBeCloseTo(transport.getProps(['base']).base);
            expect(transport.x).toBeLessThan(followingDay.x);
        } finally {
            chart.destroy();
        }
    });

    it('builds line configuration with themed legend and truncated axis labels', () => {
        const config = buildChartConfiguration({
            type: 'line',
            labels: ['Very long category name', 'Short'],
            datasets: [{ label: 'Balance', data: [10, 20], color: '#67a6c1' }],
            themeColors,
        });
        const options = config.options as ChartOptions<HomeChartType>;

        expect(config.data.datasets[0]).toEqual(
            expect.objectContaining({
                backgroundColor: '#67a6c133',
                borderColor: '#67a6c1',
                borderWidth: 2,
                fill: true,
            }),
        );
        expect(config.options?.plugins?.legend?.display).toBe(true);
        expect(config.options?.plugins?.legend?.labels?.color).toBe('#dddddd');
        expect(options.scales?.['x']?.ticks?.callback).toEqual(expect.any(Function));
        expect(truncateChartAxisLabel(['Very long category name'], 0)).toBe('Very long c…');
    });
});
