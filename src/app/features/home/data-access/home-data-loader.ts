import { Injectable, inject } from '@angular/core';
import {
    Observable,
    catchError,
    from,
    map,
    mergeMap,
    of,
    range,
    reduce,
    switchMap,
    toArray,
} from 'rxjs';
import { AccountResponse, MonthBalanceResponse, PagedResponse } from './home-api.models';
import { HomeApiService } from './home-api.service';

type RateAccount = Pick<AccountResponse, 'id' | 'currencyCode'>;

export class ExchangeRateMap extends Map<string, number> {
    updatedAtUtc?: string;
    isStale = false;
}

/** Bounded requests keep mobile connections responsive; page order remains deterministic. */
export function loadAllPages<T>(
    loadPage: (page: number) => Observable<PagedResponse<T>>,
): Observable<T[]> {
    return loadPage(1).pipe(
        switchMap((first) => {
            if (first.totalPages <= 1) return of(first.items);
            return range(2, first.totalPages - 1).pipe(
                mergeMap(
                    (page) => loadPage(page).pipe(map((result) => ({ page, items: result.items }))),
                    4,
                ),
                toArray(),
                map((pages) => [
                    ...first.items,
                    ...pages.sort((a, b) => a.page - b.page).flatMap((page) => page.items),
                ]),
            );
        }),
    );
}

@Injectable({ providedIn: 'root' })
export class HomeDataLoader {
    private readonly api = inject(HomeApiService);

    monthBalances(
        accounts: AccountResponse[],
        months: Date[],
        loadBalance = (id: string, year: number, month: number) =>
            this.api.getMonthBalance(id, year, month),
    ): Observable<MonthBalanceResponse[]> {
        return from(
            accounts.flatMap((account) => months.map((month) => ({ account, month }))),
        ).pipe(
            mergeMap(
                ({ account, month }) =>
                    loadBalance(account.id, month.getFullYear(), month.getMonth() + 1),
                4,
            ),
            toArray(),
        );
    }

    exchangeRates(
        accounts: AccountResponse[],
        currency: string,
        historicalAccounts: ReadonlyArray<RateAccount> = [],
    ): Observable<ExchangeRateMap> {
        const target = accounts.find((account) => account.currencyCode === currency);
        const activeIds = new Set(accounts.map((account) => account.id));
        const groups = new Map<string, Set<string>>();
        for (const account of [...accounts, ...historicalAccounts]) {
            const group = groups.get(account.currencyCode) ?? new Set<string>();
            group.add(account.id);
            groups.set(account.currencyCode, group);
        }
        return from(groups.entries()).pipe(
            mergeMap(([code, group]) => {
                if (code === currency)
                    return of({
                        group,
                        rate: 1,
                        isStale: false,
                        updatedAtUtc: undefined as string | undefined,
                    });
                const sourceId = [...group].find((id) => activeIds.has(id));
                const request =
                    target && sourceId
                        ? this.api.getTransferRate(sourceId, target.id)
                        : this.api.getExchangeRate(code, currency);
                return request.pipe(
                    map((response) => ({
                        group,
                        rate:
                            Number.isFinite(response.rate) && response.rate > 0
                                ? response.rate
                                : NaN,
                        isStale: response.isStale ?? false,
                        updatedAtUtc: response.updatedAtUtc,
                    })),
                    catchError(() =>
                        of({
                            group,
                            rate: NaN,
                            isStale: false,
                            updatedAtUtc: undefined as string | undefined,
                        }),
                    ),
                );
            }, 4),
            reduce((rates, result) => {
                result.group.forEach((accountId) => rates.set(accountId, result.rate));
                rates.isStale ||= result.isStale;
                if (
                    result.updatedAtUtc &&
                    (!rates.updatedAtUtc || result.updatedAtUtc < rates.updatedAtUtc)
                )
                    rates.updatedAtUtc = result.updatedAtUtc;
                return rates;
            }, new ExchangeRateMap()),
        );
    }
}
