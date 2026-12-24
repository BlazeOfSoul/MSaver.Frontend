import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
    SectionTabsComponent,
    SectionTabOption,
} from '../../../../../shared/ui/section-tabs/section-tabs';
import { Button } from '../../../../../shared/ui/button/button';
import { MsSelectOption, SelectComponent } from '../../../../../shared/ui/select/select';
import { AnalyticsMetricCard } from '../../home-page.models';

export type AnalyticsViewId = 'monthly' | 'plan' | 'yearly' | 'tables';

export type AnalyticsViewOption = SectionTabOption<AnalyticsViewId>;

@Component({
    selector: 'ms-analytics-overview-panel',
    standalone: true,
    imports: [Button, SelectComponent, SectionTabsComponent],
    templateUrl: './analytics-overview-panel.component.html',
    styleUrls: [
        './analytics-overview-panel.component.css',
        './analytics-overview-panel.part-2.css',
    ],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalyticsOverviewPanelComponent {
    metrics = input.required<ReadonlyArray<AnalyticsMetricCard>>();
    accountOptions = input.required<ReadonlyArray<MsSelectOption>>();
    selectedAccountId = input.required<string>();
    views = input.required<ReadonlyArray<AnalyticsViewOption>>();
    activeView = input.required<AnalyticsViewId>();
    exportDisabled = input(false);
    exportLoading = input(false);

    accountChange = output<string>();
    viewChange = output<AnalyticsViewId>();
    exportRequested = output<void>();
}
