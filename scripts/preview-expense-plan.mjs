// npm run build -- --output-path .tmp/remaining-build
// node scripts/preview-expense-plan.mjs
// Local only. All transactions and edits live in this process.
import express from 'express';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve('.tmp/remaining-build/browser');
const index = readFileSync(resolve(dist, 'index.csr.html'), 'utf8');
const app = express();
const port = Number(process.env.PLAN_PORT ?? 4329);
const now = new Date();
const year = now.getFullYear();
const month = now.getMonth();
const user = {
    id: 'plan-preview',
    username: 'Демо',
    email: 'demo@example.test',
    clientId: 'local',
    applicationCurrencyCode: 'RUB',
};
const accounts = [
    { id: 'card', name: 'Основная карта', color: '#20bf88', isPrimary: true },
    { id: 'cash', name: 'Наличные', color: '#769fee', isPrimary: false },
].map((a) => ({ ...a, currencyCode: 'RUB', currentBalance: 0, isArchived: false }));
const categories = [
    ['food', 'Продукты', '#2ab983', [22500, 24300, 25200]],
    ['home', 'Дом', '#749dff', [8800, 8600, 9600]],
    ['cafe', 'Кафе', '#e89a4d', [5100, 6300, 6600]],
    ['fun', 'Досуг', '#b197ff', [4500, 5100, 5400]],
    ['transport', 'Транспорт', '#38bdd7', [4200, 4800, 4500]],
    ['health', 'Здоровье', '#e96e92', [1800, 7500, 2700]],
    ['salary', 'Зарплата', '#37cd95', []],
].map(([id, name, color, history]) => ({
    id,
    name,
    color,
    history,
    type: id === 'salary' ? 'Credit' : 'Debit',
    isSystem: false,
}));
const transactions = [];
function post(offset, day, id, amount, description, accountIndex = 0) {
    const category = categories.find((c) => c.id === id);
    transactions.push({
        id: 'tx' + transactions.length,
        category,
        account: accounts[accountIndex],
        date: new Date(
            year,
            month + offset,
            offset === 0 ? Math.min(day, now.getDate()) : day,
            12,
        ).toISOString(),
        amount: category.type === 'Debit' ? -amount : amount,
        description,
    });
}
// Two categories only have data this year so both averaging periods are visible.
const newCategories = new Set(['fun', 'health']);
for (let offset = -12 - month; offset < 0; offset++) {
    const lastYear = offset < -month;
    for (const { id, name, history } of categories) {
        if (!history.length || (lastYear && newCategories.has(id))) continue;
        const average = history.reduce((a, b) => a + b, 0) / history.length;
        const base =
            !lastYear && offset < -month + (month % history.length)
                ? average
                : history[(offset + 24) % history.length];
        const value = !lastYear && !newCategories.has(id) ? base + 300 : base;
        const cash = Math.floor(value / 4);
        post(offset, 4, id, value - cash, name);
        post(offset, 19, id, cash, name, 1);
    }
    post(offset, 1, 'salary', 45500, 'Зарплата');
    post(offset, 1, 'salary', 13500, 'Аванс', 1);
}
post(0, 1, 'salary', 85000, 'Зарплата');
for (const entry of [
    [2, 'food', 4120, 'Супермаркет'],
    [6, 'food', 2310, 'Рынок', 1],
    [10, 'food', 3500, 'Супермаркет'],
    [16, 'food', 3920, 'Доставка продуктов'],
    [20, 'food', 1650, 'Рынок', 1],
    [24, 'food', 3300, 'Супермаркет'],
    [4, 'home', 5650, 'Коммунальные услуги'],
    [13, 'home', 920, 'Товары для дома', 1],
    [21, 'home', 780, 'Интернет'],
    [2, 'cafe', 790, 'Кофейня'],
    [5, 'cafe', 1250, 'Завтрак', 1],
    [9, 'cafe', 680, 'Кофейня'],
    [17, 'cafe', 1720, 'Пиццерия'],
    [22, 'cafe', 830, 'Обед', 1],
    [25, 'cafe', 1570, 'Ужин'],
    [12, 'fun', 2400, 'Театр'],
    [19, 'fun', 1100, 'Кино', 1],
    [1, 'transport', 2500, 'Проездной'],
    [11, 'transport', 440, 'Такси'],
    [16, 'transport', 620, 'Такси', 1],
    [23, 'transport', 500, 'Такси'],
    [8, 'health', 1450, 'Аптека'],
])
    post(0, ...entry);
transactions.sort((a, b) => b.date.localeCompare(a.date));
function balance(account, until = Infinity) {
    return transactions
        .filter((t) => t.account === account && Date.parse(t.date) < until)
        .reduce((sum, t) => sum + t.amount, account.isPrimary ? 5000 : 60000);
}
for (const account of accounts) account.currentBalance = balance(account);
const budgets = new Map();
const key = (year, month, categoryId, accountId) => [year, month, categoryId, accountId].join('/');
const previous = new Date(year, month - 1, 1);
budgets.set(key(year, month + 1, 'food', 'card'), 25000);
for (const [id, value] of [
    ['food', 24000],
    ['cafe', 7000],
    ['home', 9600],
    ['fun', 5500],
]) {
    budgets.set(key(previous.getFullYear(), previous.getMonth() + 1, id, 'card'), value);
}
function paged(query, data) {
    const page = Number(query.page || 1),
        size = Number(query.size || 100);
    const totalPages = Math.ceil(data.length / size);
    return {
        items: data.slice((page - 1) * size, page * size),
        page,
        size,
        totalPages,
        totalCount: data.length,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
    };
}
app.use(express.json());
app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});
app.post('/api/Auth/refresh', (_req, res) => res.json(user));
app.get('/api/Users/me', (_req, res) => res.json(user));
app.get('/api/Accounts', (req, res) =>
    res.json(paged(req.query, req.query.isArchived === 'true' ? [] : accounts)),
);
app.get('/api/Accounts/:id/month-balance', (req, res) => {
    const a = accounts.find((a) => a.id === req.params.id);
    if (!a) return res.sendStatus(404);
    const year = Number(req.query.year),
        month = Number(req.query.month);
    const openingBalance = balance(a, new Date(year, month - 1, 1));
    const closingBalance = balance(a, new Date(year, month, 1));
    res.json({
        accountId: a.id,
        accountName: a.name,
        currencyCode: a.currencyCode,
        year,
        month,
        openingBalance,
        closingBalance,
        monthChange: closingBalance - openingBalance,
    });
});
app.get('/api/Categories/order', (_req, res) => res.json({ categoryIds: [] }));
app.get('/api/Categories', (req, res) => res.json(paged(req.query, categories)));
app.get('/api/Transactions', (req, res) => {
    const q = req.query;
    res.json(
        paged(
            q,
            transactions.filter(
                (t) =>
                    (!q.fromDate || Date.parse(t.date) >= Date.parse(q.fromDate)) &&
                    (!q.toDate || Date.parse(t.date) < Date.parse(q.toDate)) &&
                    (!q.categoryId || q.categoryId === t.category.id) &&
                    (!q.accountId || q.accountId === t.account.id),
            ),
        ),
    );
});
app.get('/api/Tags', (req, res) => res.json(paged(req.query, [])));
app.get(['/api/recurring-transactions', '/api/Auth/sessions'], (_req, res) => res.json([]));
app.get('/api/Budgets', (req, res) => {
    const year = Number(req.query.year),
        month = Number(req.query.month);
    const items = [];
    for (const a of accounts)
        for (const c of categories) {
            const amount = budgets.get(key(year, month, c.id, a.id));
            if (!amount) continue;
            const spentAmount = transactions
                .filter(
                    (t) =>
                        t.account === a &&
                        t.category === c &&
                        new Date(t.date).getMonth() === month - 1 &&
                        new Date(t.date).getFullYear() === year,
                )
                .reduce((s, t) => s - t.amount, 0);
            items.push({
                accountId: a.id,
                accountName: a.name,
                currencyCode: a.currencyCode,
                categoryId: c.id,
                categoryName: c.name,
                categoryColor: c.color,
                amount,
                spentAmount,
                remainingAmount: amount - spentAmount,
                progress: (spentAmount / amount) * 100,
            });
        }
    res.json({ year, month, items });
});
app.put('/api/Budgets', ({ body: b }, res) => {
    if (!accounts.some((a) => a.id === b.accountId) || !(b.amount > 0)) return res.sendStatus(400);
    budgets.set(key(b.year, b.month, b.categoryId, b.accountId), b.amount);
    res.json(b);
});
app.delete('/api/Budgets', ({ query: q }, res) => {
    res.sendStatus(budgets.delete(key(q.year, q.month, q.categoryId, q.accountId)) ? 204 : 404);
});
app.post('/api/Budgets/copy-previous', ({ body: b }, res) => {
    const prev = new Date(b.year, b.month - 2, 1);
    const items = b.items.filter(
        (x) => !budgets.has(key(b.year, b.month, x.categoryId, b.accountId)),
    );
    if (
        items.some(
            (x) =>
                x.amount !==
                budgets.get(
                    key(prev.getFullYear(), prev.getMonth() + 1, x.categoryId, b.accountId),
                ),
        )
    )
        return res.sendStatus(409);
    for (const x of items) budgets.set(key(b.year, b.month, x.categoryId, b.accountId), x.amount);
    res.json(items.length);
});
app.use('/api', (_req, res) =>
    res.status(404).json({ message: 'Эта операция недоступна на тестовом стенде.' }),
);
app.get('/ngsw-worker.js', (_req, res) =>
    res.type('js').send('self.addEventListener("activate",()=>self.registration.unregister())'),
);
app.use(express.static(dist, { index: false, etag: false }));
const openPlan = `<script>
    document.title='MSaver · Тестовый план';
    const steps=['#home-tab-analytics','#analytics-tab-plan'];
    let attempts=0;
    const timer=setInterval(()=>{
        if(++attempts>200){clearInterval(timer);return}
        if(!steps.length){
            if(!document.querySelector('ms-expense-plan .row'))return;
            clearInterval(timer);
            if (matchMedia('(max-width: 760px)').matches) {
                document.querySelector('ms-expense-plan').scrollIntoView({block:'start'});
            }
            return;
        }
        const el=document.querySelector(steps[0]);
        if(el){el.click();steps.shift()}
    },80);
</script>`;
app.use((req, res) => {
    if (req.path.includes('.')) return res.sendStatus(404);
    res.type('html')
        .set('Cache-Control', 'no-store')
        .send(index.replace('</body>', openPlan + '</body>'));
});
app.listen(port, '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + port, transactions.length, 'test operations'),
);
