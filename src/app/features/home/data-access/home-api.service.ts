import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
    AccountResponse,
    AssignTagCategoriesRequest,
    CategoryOrderResponse,
    CategoryResponse,
    CreateAccountRequest,
    CreateRecurringTransactionRequest,
    UpdateRecurringTransactionRequest,
    CreateCategoryRequest,
    CreateTagRequest,
    CreateTransactionRequest,
    CreateTransferResponse,
    CreateTransferRequest,
    CurrentUserResponse,
    GetBudgetsResponse,
    MonthBalanceResponse,
    PagedResponse,
    PushSubscriptionRequest,
    RecurringTransactionResponse,
    TagDetailsResponse,
    TagResponse,
    TransactionResponse,
    TransferRateResponse,
    UpdateAccountRequest,
    UpdateBalanceDisplaySettingsRequest,
    UpdateCategoryOrderRequest,
    UpdateTransactionRequest,
    UpsertBudgetRequest,
    VapidPublicKeyResponse,
} from './home-api.models';

const LIST_SIZE = 100;

interface ListRequestParams {
    page?: number;
    size?: number;
}

@Injectable({
    providedIn: 'root',
})
export class HomeApiService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = environment.apiUrl;

    getCurrentUser(): Observable<CurrentUserResponse> {
        return this.http.get<CurrentUserResponse>(`${this.baseUrl}/Users/me`);
    }

    updateBalanceDisplaySettings(
        payload: UpdateBalanceDisplaySettingsRequest,
    ): Observable<CurrentUserResponse> {
        return this.http.put<CurrentUserResponse>(
            `${this.baseUrl}/Users/me/settings/balance-display`,
            payload,
        );
    }

    getAccounts(
        request: ListRequestParams & { isArchived?: boolean } = {},
    ): Observable<PagedResponse<AccountResponse>> {
        const params = new HttpParams()
            .set('page', request.page ?? 1)
            .set('size', request.size ?? LIST_SIZE)
            .set('isArchived', request.isArchived ?? false)
            .set('sortBy', 'name')
            .set('sortDirection', 'asc');

        return this.http.get<PagedResponse<AccountResponse>>(`${this.baseUrl}/Accounts`, {
            params,
        });
    }

    createAccount(payload: CreateAccountRequest): Observable<string> {
        return this.http.post<string>(`${this.baseUrl}/Accounts`, payload);
    }

    updateAccount(accountId: string, payload: UpdateAccountRequest): Observable<string> {
        return this.http.put<string>(`${this.baseUrl}/Accounts/${accountId}`, payload);
    }

    updateAccountOrder(accountIds: ReadonlyArray<string>): Observable<void> {
        return this.http.put<void>(`${this.baseUrl}/Accounts/order`, { accountIds });
    }

    deleteAccount(accountId: string): Observable<string> {
        return this.http.delete<string>(`${this.baseUrl}/Accounts/${accountId}`);
    }

    deleteArchivedAccount(accountId: string): Observable<string> {
        return this.http.delete<string>(`${this.baseUrl}/Accounts/${accountId}/permanent`);
    }

    restoreAccount(accountId: string): Observable<string> {
        return this.http.post<string>(`${this.baseUrl}/Accounts/${accountId}/restore`, null);
    }

    getMonthBalance(
        accountId: string,
        year: number,
        month: number,
    ): Observable<MonthBalanceResponse> {
        const params = new HttpParams().set('year', year).set('month', month);

        return this.http.get<MonthBalanceResponse>(
            `${this.baseUrl}/Accounts/${accountId}/month-balance`,
            { params },
        );
    }

    getCategories(request: ListRequestParams = {}): Observable<PagedResponse<CategoryResponse>> {
        const params = new HttpParams()
            .set('page', request.page ?? 1)
            .set('size', request.size ?? LIST_SIZE)
            .set('sortBy', 'name')
            .set('sortDirection', 'asc');

        return this.http.get<PagedResponse<CategoryResponse>>(`${this.baseUrl}/Categories`, {
            params,
        });
    }

    createCategory(payload: CreateCategoryRequest): Observable<string> {
        return this.http.post<string>(`${this.baseUrl}/Categories`, payload);
    }

    updateCategory(categoryId: string, payload: CreateCategoryRequest): Observable<string> {
        return this.http.put<string>(`${this.baseUrl}/Categories/${categoryId}`, payload);
    }

    getCategoryOrder(): Observable<CategoryOrderResponse> {
        return this.http.get<CategoryOrderResponse>(`${this.baseUrl}/Categories/order`);
    }

    updateCategoryOrder(payload: UpdateCategoryOrderRequest): Observable<void> {
        return this.http.put<void>(`${this.baseUrl}/Categories/order`, payload);
    }

    resetCategoryOrder(payload: UpdateCategoryOrderRequest): Observable<void> {
        return this.updateCategoryOrder(payload);
    }

    deleteCategory(categoryId: string): Observable<string> {
        return this.http.delete<string>(`${this.baseUrl}/Categories/${categoryId}`);
    }

    getTags(request: ListRequestParams = {}): Observable<PagedResponse<TagResponse>> {
        const params = new HttpParams()
            .set('page', request.page ?? 1)
            .set('size', request.size ?? LIST_SIZE)
            .set('sortBy', 'name')
            .set('sortDirection', 'asc');

        return this.http.get<PagedResponse<TagResponse>>(`${this.baseUrl}/Tags`, {
            params,
        });
    }

    getTagById(tagId: string): Observable<TagDetailsResponse> {
        return this.http.get<TagDetailsResponse>(`${this.baseUrl}/Tags/${tagId}`);
    }

    createTag(payload: CreateTagRequest): Observable<string> {
        return this.http.post<string>(`${this.baseUrl}/Tags`, payload);
    }

    deleteTag(tagId: string): Observable<string> {
        return this.http.delete<string>(`${this.baseUrl}/Tags/${tagId}`);
    }

    assignTagCategories(tagId: string, payload: AssignTagCategoriesRequest): Observable<string> {
        return this.http.put<string>(`${this.baseUrl}/Tags/${tagId}/categories`, payload);
    }

    getTransactions(params: {
        accountId?: string;
        categoryId?: string;
        fromDate?: string;
        toDate: string;
        search?: string;
        page?: number;
        size?: number;
    }): Observable<PagedResponse<TransactionResponse>> {
        let httpParams = new HttpParams()
            .set('page', params.page ?? 1)
            .set('size', params.size ?? LIST_SIZE)
            .set('toDate', params.toDate)
            .set('sortBy', 'date')
            .set('sortDirection', 'desc');

        if (params.fromDate) {
            httpParams = httpParams.set('fromDate', params.fromDate);
        }

        if (params.categoryId) {
            httpParams = httpParams.set('categoryId', params.categoryId);
        }

        if (params.accountId) {
            httpParams = httpParams.set('accountId', params.accountId);
        }

        const search = params.search?.trim();

        if (search) {
            httpParams = httpParams.set('search', search);
        }

        return this.http.get<PagedResponse<TransactionResponse>>(`${this.baseUrl}/Transactions`, {
            params: httpParams,
        });
    }

    createTransaction(payload: CreateTransactionRequest): Observable<string> {
        return this.http.post<string>(`${this.baseUrl}/Transactions`, payload);
    }

    updateTransaction(
        transactionId: string,
        payload: UpdateTransactionRequest,
    ): Observable<string> {
        return this.http.put<string>(`${this.baseUrl}/Transactions/${transactionId}`, payload);
    }

    deleteTransaction(transactionId: string): Observable<string> {
        return this.http.delete<string>(`${this.baseUrl}/Transactions/${transactionId}`);
    }

    createTransfer(payload: CreateTransferRequest): Observable<CreateTransferResponse> {
        return this.http.post<CreateTransferResponse>(
            `${this.baseUrl}/Transactions/transfer`,
            payload,
        );
    }

    getTransferRate(fromAccountId: string, toAccountId: string): Observable<TransferRateResponse> {
        const params = new HttpParams()
            .set('fromAccountId', fromAccountId)
            .set('toAccountId', toAccountId);

        return this.http.get<TransferRateResponse>(`${this.baseUrl}/Transactions/transfer-rate`, {
            params,
        });
    }

    getExchangeRate(
        fromCurrencyCode: string,
        toCurrencyCode: string,
    ): Observable<TransferRateResponse> {
        const params = new HttpParams()
            .set('fromCurrencyCode', fromCurrencyCode)
            .set('toCurrencyCode', toCurrencyCode);
        return this.http.get<TransferRateResponse>(`${this.baseUrl}/exchange-rates`, { params });
    }

    getBudgets(year: number, month: number, timeZoneId: string): Observable<GetBudgetsResponse> {
        const params = new HttpParams()
            .set('year', year)
            .set('month', month)
            .set('timeZoneId', timeZoneId);
        return this.http.get<GetBudgetsResponse>(`${this.baseUrl}/Budgets`, { params });
    }

    copyPreviousBudgets(payload: {
        accountId: string;
        year: number;
        month: number;
        items: { categoryId: string; amount: number }[];
    }): Observable<number> {
        return this.http.post<number>(this.baseUrl + '/Budgets/copy-previous', payload);
    }

    upsertBudget(payload: UpsertBudgetRequest): Observable<unknown> {
        return this.http.put(`${this.baseUrl}/Budgets`, payload);
    }

    deleteBudget(
        payload: Pick<UpsertBudgetRequest, 'accountId' | 'categoryId' | 'year' | 'month'>,
    ): Observable<void> {
        const params = new HttpParams()
            .set('accountId', payload.accountId)
            .set('categoryId', payload.categoryId)
            .set('year', payload.year)
            .set('month', payload.month);
        return this.http.delete<void>(`${this.baseUrl}/Budgets`, { params });
    }

    getRecurringTransactions(): Observable<RecurringTransactionResponse[]> {
        return this.http.get<RecurringTransactionResponse[]>(
            `${this.baseUrl}/recurring-transactions`,
        );
    }

    createRecurringTransaction(
        payload: CreateRecurringTransactionRequest,
    ): Observable<RecurringTransactionResponse> {
        return this.http.post<RecurringTransactionResponse>(
            `${this.baseUrl}/recurring-transactions`,
            payload,
        );
    }

    completeRecurringTransaction(id: string): Observable<string> {
        return this.http.post<string>(`${this.baseUrl}/recurring-transactions/${id}/complete`, {});
    }

    updateRecurringTransaction(
        id: string,
        payload: UpdateRecurringTransactionRequest,
    ): Observable<RecurringTransactionResponse> {
        return this.http.put<RecurringTransactionResponse>(
            `${this.baseUrl}/recurring-transactions/${id}`,
            payload,
        );
    }

    skipRecurringTransaction(id: string): Observable<void> {
        return this.http.post<void>(`${this.baseUrl}/recurring-transactions/${id}/skip`, {});
    }

    deleteRecurringTransaction(id: string): Observable<void> {
        return this.http.delete<void>(`${this.baseUrl}/recurring-transactions/${id}`);
    }

    getVapidPublicKey(): Observable<VapidPublicKeyResponse> {
        return this.http.get<VapidPublicKeyResponse>(
            `${this.baseUrl}/push-subscriptions/vapid-public-key`,
        );
    }

    registerPushSubscription(payload: PushSubscriptionRequest): Observable<void> {
        return this.http.post<void>(`${this.baseUrl}/push-subscriptions`, payload);
    }

    unregisterPushSubscription(endpoint: string): Observable<void> {
        return this.http.delete<void>(`${this.baseUrl}/push-subscriptions`, { body: { endpoint } });
    }
}
