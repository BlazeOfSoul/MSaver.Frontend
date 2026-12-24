import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { HomeApiService } from './home-api.service';

describe('HomeApiService', () => {
    let service: HomeApiService;
    let httpMock: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting(), HomeApiService],
        });

        service = TestBed.inject(HomeApiService);
        httpMock = TestBed.inject(HttpTestingController);
    });

    afterEach(() => {
        httpMock.verify();
    });

    it('only requests archived accounts explicitly and restores the original account by id', () => {
        service.getAccounts().subscribe();
        const active = httpMock.expectOne((req) => req.url === `${environment.apiUrl}/Accounts`);
        expect(active.request.params.get('isArchived')).toBe('false');
        active.flush({ items: [] });

        service.getAccounts({ page: 2, isArchived: true }).subscribe();
        const archive = httpMock.expectOne((req) => req.url === `${environment.apiUrl}/Accounts`);
        expect(archive.request.params.get('isArchived')).toBe('true');
        expect(archive.request.params.get('page')).toBe('2');
        archive.flush({ items: [] });

        service.restoreAccount('travel').subscribe();
        const restore = httpMock.expectOne(`${environment.apiUrl}/Accounts/travel/restore`);
        expect(restore.request.method).toBe('POST');
        restore.flush('travel');

        service.deleteArchivedAccount('travel').subscribe();
        const remove = httpMock.expectOne(environment.apiUrl + '/Accounts/travel/permanent');
        expect(remove.request.method).toBe('DELETE');
        remove.flush('travel');
    });

    it('sends only the chosen previous amounts for a single target month', () => {
        const payload = {
            year: 2027,
            month: 1,
            accountId: 'main',
            items: [{ categoryId: 'food', amount: 20 }],
        };
        service.copyPreviousBudgets(payload).subscribe();
        const copy = httpMock.expectOne(environment.apiUrl + '/Budgets/copy-previous');
        expect(copy.request.method).toBe('POST');
        expect(copy.request.body).toEqual(payload);
        copy.flush(1);
    });

    it('updates a schedule through PUT while preserving its active state and monthly anchor', () => {
        const payload = {
            accountId: 'account-id',
            categoryId: 'category-id',
            amount: -15,
            description: 'Subscription',
            frequency: 'Monthly' as const,
            nextOccurrenceAt: '2026-10-31T08:00:00Z',
            timeZoneId: 'Europe/Minsk',
            notificationsEnabled: false,
            dayOfMonth: 31,
            isActive: true,
        };
        service.updateRecurringTransaction('recurring-id', payload).subscribe();
        const request = httpMock.expectOne(
            `${environment.apiUrl}/recurring-transactions/recurring-id`,
        );
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual(payload);
        request.flush({ id: 'recurring-id', ...payload });
    });

    it('updates the existing category by id with its name, color and type', () => {
        const changes = { name: 'Дом', type: 'Debit' as const, color: '#123456' };
        service.updateCategory('rent-id', changes).subscribe();
        const request = httpMock.expectOne(environment.apiUrl + '/Categories/rent-id');
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual(changes);
        request.flush('rent-id');
    });

    it('loads the saved category order for the current user', () => {
        service.getCategoryOrder().subscribe((response) => {
            expect(response.categoryIds).toEqual(['rent-id', 'food-id']);
        });

        const request = httpMock.expectOne(`${environment.apiUrl}/Categories/order`);
        expect(request.request.method).toBe('GET');
        request.flush({ categoryIds: ['rent-id', 'food-id'] });
    });

    it('updates the saved category order for the current user', () => {
        service.updateCategoryOrder({ categoryIds: ['rent-id', 'food-id'] }).subscribe();

        const request = httpMock.expectOne(`${environment.apiUrl}/Categories/order`);
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual({ categoryIds: ['rent-id', 'food-id'] });
        request.flush(null);
    });

    it('resets the saved category order for the current user through the existing PUT endpoint', () => {
        service.resetCategoryOrder({ categoryIds: ['food-id', 'rent-id'] }).subscribe();

        const request = httpMock.expectOne(`${environment.apiUrl}/Categories/order`);
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual({ categoryIds: ['food-id', 'rent-id'] });
        request.flush(null);
    });

    it('updates the saved balance display setting for the current user', () => {
        service.updateBalanceDisplaySettings({ balanceDisplayAccountId: 'all' }).subscribe();

        const request = httpMock.expectOne(
            `${environment.apiUrl}/Users/me/settings/balance-display`,
        );
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toEqual({ balanceDisplayAccountId: 'all' });
        request.flush({
            id: 'user-123',
            username: 'Alex',
            email: 'alex@example.com',
            balanceDisplayAccountId: 'all',
        });
    });

    it('sends trimmed server-side transaction filters with pagination', () => {
        service
            .getTransactions({
                accountId: 'account-id',
                fromDate: '2026-08-01T00:00:00.000Z',
                toDate: '2026-09-01T00:00:00.000Z',
                search: '  salary  ',
                page: 2,
                size: 25,
            })
            .subscribe();

        const request = httpMock.expectOne(
            (candidate) => candidate.url === `${environment.apiUrl}/Transactions`,
        );

        expect(request.request.method).toBe('GET');
        expect(request.request.params.get('accountId')).toBe('account-id');
        expect(request.request.params.get('fromDate')).toBe('2026-08-01T00:00:00.000Z');
        expect(request.request.params.get('toDate')).toBe('2026-09-01T00:00:00.000Z');
        expect(request.request.params.get('search')).toBe('salary');
        expect(request.request.params.get('page')).toBe('2');
        expect(request.request.params.get('size')).toBe('25');
        expect(request.request.params.get('sortBy')).toBe('date');
        expect(request.request.params.get('sortDirection')).toBe('desc');
        request.flush({
            items: [],
            page: 2,
            size: 25,
            totalCount: 0,
            totalPages: 1,
            hasPreviousPage: false,
            hasNextPage: false,
        });
    });

    it('loads earlier debt history using the existing category filter without a start date', () => {
        service
            .getTransactions({
                categoryId: 'debt-category-id',
                toDate: '2026-01-01T00:00:00.000Z',
                page: 2,
            })
            .subscribe();

        const request = httpMock.expectOne(
            (candidate) => candidate.url === `${environment.apiUrl}/Transactions`,
        );

        expect(request.request.method).toBe('GET');
        expect(request.request.params.get('categoryId')).toBe('debt-category-id');
        expect(request.request.params.has('fromDate')).toBe(false);
        expect(request.request.params.get('toDate')).toBe('2026-01-01T00:00:00.000Z');
        expect(request.request.params.get('page')).toBe('2');
        expect(request.request.params.get('size')).toBe('100');
        request.flush({ items: [], totalPages: 0 });
    });

    it('skips the current recurring occurrence through the dedicated action endpoint', () => {
        service.skipRecurringTransaction('recurring-id').subscribe();

        const request = httpMock.expectOne(
            `${environment.apiUrl}/recurring-transactions/recurring-id/skip`,
        );
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({});
        request.flush(null);
    });
});
