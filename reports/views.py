from datetime import date
from decimal import Decimal

from django.db.models import Count, DecimalField, Min, Q, Sum
from django.db.models.functions import Coalesce, TruncDay, TruncMonth
from django.utils import timezone
from django.utils.dateparse import parse_date
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from budgets.models import BudgetItem, BudgetPlan
from transactions.aggregation import (
    net_worth_flow_predicates,
    off_budget_account_ids,
)
from transactions.models import Transaction
from wallets.models import Account, Purpose
from wishlist.models import Wishlist, WishlistDeposit, WishlistItem

from .serializers import (
    CashflowReportSerializer,
    NetWorthSerializer,
    PurposesHistoryReportSerializer,
    PurposesReportSerializer,
    SpendingDailyReportSerializer,
    SpendingMonthlyReportSerializer,
    SpendingReportSerializer,
    WishlistReportSerializer,
)

ZERO = Decimal("0")
CENT = Decimal("0.01")

_DATE_PARAMS = [
    OpenApiParameter(
        "date_from", OpenApiTypes.DATE, description="Inclusive lower bound on tx_date."
    ),
    OpenApiParameter(
        "date_to", OpenApiTypes.DATE, description="Inclusive upper bound on tx_date."
    ),
]


def account_balances(before=None):
    """Return {account_id: balance} in a constant number of queries (no N+1).

    balance = opening_balance + Σ(incoming) − Σ(outgoing), matching
    Account.balance but computed in bulk. With `before` (a date), only
    transactions dated strictly earlier count — the balance at the start of
    that day."""
    txs = Transaction.objects.all()
    if before is not None:
        txs = txs.filter(tx_date__lt=before)
    incoming = {
        r["destination_account"]: r["s"]
        for r in txs.filter(destination_account__isnull=False)
        .values("destination_account")
        .annotate(s=Sum("amount"))
    }
    outgoing = {
        r["source_account"]: r["s"]
        for r in txs.filter(source_account__isnull=False)
        .values("source_account")
        .annotate(s=Sum("amount"))
    }
    return {
        acc.id: acc.opening_balance
        + incoming.get(acc.id, ZERO)
        - outgoing.get(acc.id, ZERO)
        for acc in Account.objects.all()
    }


def _date_bounds(request):
    return (
        parse_date(request.query_params.get("date_from") or ""),
        parse_date(request.query_params.get("date_to") or ""),
    )


class NetWorthView(APIView):
    """Balances grouped into assets and liabilities, with total net worth.
    Liability balances are negative, so net_worth = total_assets + total_liabilities."""

    @extend_schema(responses=NetWorthSerializer)
    def get(self, request):
        balances = account_balances()
        assets, liabilities = [], []
        for a in Account.objects.filter(is_active=True).order_by("name"):
            row = {
                "id": a.id,
                "name": a.name,
                "type": a.type,
                "balance": balances.get(a.id, ZERO),
            }
            (liabilities if a.is_liability else assets).append(row)

        total_assets = sum((r["balance"] for r in assets), ZERO)
        total_liabilities = sum((r["balance"] for r in liabilities), ZERO)
        data = {
            "assets": assets,
            "total_assets": total_assets,
            "liabilities": liabilities,
            "total_liabilities": total_liabilities,
            "net_worth": total_assets + total_liabilities,
        }
        return Response(NetWorthSerializer(data).data)


def _spending_queryset(date_from, date_to):
    """Actual spending: categorised money that left the everyday money.

    Counts (with `affects_cashflow` and a subcategory):
    - an external purchase or bill (source only) from ANY account, off-budget
      funds included — spending out of a fund is when that money is spent;
    - a categorised transfer out of a checking account to any own account that
      is not an off-budget fund — e.g. a mortgage overpayment or an investment
      contribution the user booked under a subcategory.
    Not counted: uncategorised transfers (plain moves between own accounts),
    moving money into an off-budget fund (only set aside), and transfers that
    don't start in checking (savings → checking, fund → checking, fund → fund).
    Budget progress keeps the off-budget boundary instead."""
    external = Q(source_account__isnull=False, destination_account__isnull=True)
    from_checking = Q(
        source_account__type=Account.Type.CHECKING, destination_account__isnull=False
    ) & ~Q(destination_account__in=off_budget_account_ids())
    qs = Transaction.objects.filter(
        external | from_checking, affects_cashflow=True, subcategory__isnull=False
    )
    if date_from:
        qs = qs.filter(tx_date__gte=date_from)
    if date_to:
        qs = qs.filter(tx_date__lte=date_to)
    return qs


class SpendingView(APIView):
    """Actual spending grouped by category (with subcategory breakdown) — see
    `_spending_queryset` for what counts."""

    @extend_schema(parameters=_DATE_PARAMS, responses=SpendingReportSerializer)
    def get(self, request):
        date_from, date_to = _date_bounds(request)
        qs = _spending_queryset(date_from, date_to)

        rows = (
            qs.values(
                "subcategory__id",
                "subcategory__name",
                "subcategory__category__id",
                "subcategory__category__name",
                "subcategory__category__kind",
            )
            .annotate(total=Sum("amount"))
            .order_by("subcategory__category__name", "subcategory__name")
        )

        categories = {}
        for r in rows:
            cat = categories.setdefault(
                r["subcategory__category__id"],
                {
                    "id": r["subcategory__category__id"],
                    "name": r["subcategory__category__name"],
                    "kind": r["subcategory__category__kind"],
                    "total": ZERO,
                    "subcategories": [],
                },
            )
            cat["subcategories"].append(
                {
                    "id": r["subcategory__id"],
                    "name": r["subcategory__name"],
                    "total": r["total"],
                }
            )
            cat["total"] += r["total"]

        category_list = list(categories.values())
        total = sum((c["total"] for c in category_list), ZERO)
        data = {
            "date_from": date_from,
            "date_to": date_to,
            "total": total,
            "categories": category_list,
        }
        return Response(SpendingReportSerializer(data).data)


def _spending_breakdown(qs, trunc, fmt, key):
    """Group a spending queryset by period (`trunc` of tx_date) and category.

    Returns (categories, periods): every category in the range, largest total
    first; and one entry per period that has spending — `{key: fmt(period),
    total, categories: [{id, total, subcategories: [{id, total}]}]}` — carrying
    only the categories (and subcategories) it has. The subcategory split lets
    the client leave individual subcategories out of the chart."""
    rows = (
        qs.annotate(period=trunc("tx_date"))
        .values(
            "period",
            "subcategory__id",
            "subcategory__category__id",
            "subcategory__category__name",
        )
        .annotate(total=Sum("amount"))
        .order_by("period", "subcategory__category__name", "subcategory__id")
    )

    categories = {}
    periods = {}
    for r in rows:
        cid = r["subcategory__category__id"]
        cat = categories.setdefault(
            cid, {"id": cid, "name": r["subcategory__category__name"], "total": ZERO}
        )
        cat["total"] += r["total"]

        label = r["period"].strftime(fmt)
        period = periods.setdefault(
            label, {key: label, "total": ZERO, "categories": {}}
        )
        pcat = period["categories"].setdefault(
            cid, {"id": cid, "total": ZERO, "subcategories": []}
        )
        pcat["subcategories"].append({"id": r["subcategory__id"], "total": r["total"]})
        pcat["total"] += r["total"]
        period["total"] += r["total"]

    for period in periods.values():
        period["categories"] = list(period["categories"].values())

    ordered = sorted(categories.values(), key=lambda c: (-c["total"], c["name"]))
    return ordered, list(periods.values())


class SpendingMonthlyView(APIView):
    """Spending per month, broken down by category — same boundary as
    SpendingView. `categories` lists every category present in the range,
    largest total first; each month carries only the categories it has."""

    @extend_schema(parameters=_DATE_PARAMS, responses=SpendingMonthlyReportSerializer)
    def get(self, request):
        date_from, date_to = _date_bounds(request)
        categories, months = _spending_breakdown(
            _spending_queryset(date_from, date_to), TruncMonth, "%Y-%m", "month"
        )
        data = {
            "date_from": date_from,
            "date_to": date_to,
            "categories": categories,
            "months": months,
        }
        return Response(SpendingMonthlyReportSerializer(data).data)


class SpendingDailyView(APIView):
    """Spending per day, broken down by category — the daily counterpart of
    SpendingMonthlyView (same boundary and shape, keyed by `date`)."""

    @extend_schema(parameters=_DATE_PARAMS, responses=SpendingDailyReportSerializer)
    def get(self, request):
        date_from, date_to = _date_bounds(request)
        categories, days = _spending_breakdown(
            _spending_queryset(date_from, date_to), TruncDay, "%Y-%m-%d", "date"
        )
        data = {
            "date_from": date_from,
            "date_to": date_to,
            "categories": categories,
            "days": days,
        }
        return Response(SpendingDailyReportSerializer(data).data)


class CashflowView(APIView):
    """Monthly income, expense, and net across all accounts, so net is the
    month's change in net worth. Every account-to-account transfer is excluded —
    including contributions into an off-budget fund — while money entering or
    leaving any account (off-budget ones too) counts. Budget semantics
    (off-budget boundary) live in the budget-progress report."""

    @extend_schema(parameters=_DATE_PARAMS, responses=CashflowReportSerializer)
    def get(self, request):
        date_from, date_to = _date_bounds(request)
        income_q, expense_q = net_worth_flow_predicates()
        # Net-worth-only revaluations moved no money, so they are not cashflow.
        qs = Transaction.objects.filter(income_q | expense_q, affects_cashflow=True)
        if date_from:
            qs = qs.filter(tx_date__gte=date_from)
        if date_to:
            qs = qs.filter(tx_date__lte=date_to)

        rows = (
            qs.annotate(month=TruncMonth("tx_date"))
            .values("month")
            .annotate(
                income=Sum("amount", filter=income_q),
                expense=Sum("amount", filter=expense_q),
            )
            .order_by("month")
        )

        months = []
        tot_income = tot_expense = ZERO
        for r in rows:
            income = r["income"] or ZERO
            expense = r["expense"] or ZERO
            tot_income += income
            tot_expense += expense
            months.append(
                {
                    "month": r["month"].strftime("%Y-%m"),
                    "income": income,
                    "expense": expense,
                    "net": income - expense,
                }
            )

        data = {
            "date_from": date_from,
            "date_to": date_to,
            "months": months,
            "totals": {
                "income": tot_income,
                "expense": tot_expense,
                "net": tot_income - tot_expense,
            },
        }
        return Response(CashflowReportSerializer(data).data)


class PurposesView(APIView):
    """Per purpose: earmarked total (Σ balances of its accounts) vs target."""

    @extend_schema(responses=PurposesReportSerializer)
    def get(self, request):
        balances = account_balances()
        purposes = []
        for p in Purpose.objects.all().order_by("name").prefetch_related("accounts"):
            accounts = [
                {"id": a.id, "name": a.name, "balance": balances.get(a.id, ZERO)}
                for a in p.accounts.all()
            ]
            current = sum((a["balance"] for a in accounts), ZERO)
            progress = (
                round(float(current / p.target_amount), 4) if p.target_amount else None
            )
            purposes.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "target_amount": p.target_amount,
                    "current_amount": current,
                    "progress": progress,
                    "accounts": accounts,
                }
            )
        return Response(PurposesReportSerializer({"purposes": purposes}).data)


class PurposesHistoryView(APIView):
    """Month-end balances over time, for charting: one series per purpose
    (Σ balances of its accounts) and one per liability account (negative
    while debt is outstanding).

    Months run without gaps from date_from's month (default: the month of the
    earliest transaction) through date_to's month (default: the current
    month). Balances are full balances, not changes within the range, so the
    first month includes opening balances and everything before it. Accounts
    are grouped by the purpose they have today — reassignments are not
    tracked, so a moved account's whole history follows its current purpose.
    Transfers between accounts of the same purpose cancel out. Purposes with
    no accounts are omitted. A liability earmarked for a purpose counts only
    in that purpose; an inactive liability is omitted when it stays at zero
    for the whole range (a loan paid off earlier)."""

    @extend_schema(parameters=_DATE_PARAMS, responses=PurposesHistoryReportSerializer)
    def get(self, request):
        date_from, date_to = _date_bounds(request)

        group_of = {}
        for acc_id, purpose_id in Account.objects.filter(
            purpose__isnull=False
        ).values_list("id", "purpose_id"):
            group_of[acc_id] = ("purpose", purpose_id)
        liabilities = list(
            Account.objects.filter(
                type=Account.Type.LIABILITY, purpose__isnull=True
            ).order_by("name")
        )
        for acc in liabilities:
            group_of[acc.id] = ("liability", acc.id)
        purposes = list(
            Purpose.objects.filter(
                id__in={g[1] for g in group_of.values() if g[0] == "purpose"}
            ).order_by("id")
        )
        groups = set(group_of.values())

        if date_from:
            start = date_from.replace(day=1)
        else:
            first = Transaction.objects.aggregate(d=Min("tx_date"))["d"]
            start = first.replace(day=1) if first else None
        end = (date_to or timezone.localdate()).replace(day=1)

        months = []
        if start is not None and start <= end:
            m = start
            while m <= end:
                months.append(m)
                m = _add_months(m, 1)

        running = dict.fromkeys(groups, ZERO)
        series = {g: [] for g in groups}
        if months:
            for acc_id, bal in account_balances(before=start).items():
                if acc_id in group_of:
                    running[group_of[acc_id]] += bal

            delta = {}
            txs = Transaction.objects.filter(
                tx_date__gte=start, tx_date__lt=_add_months(end, 1)
            ).annotate(month=TruncMonth("tx_date"))
            for leg, sign in (("destination_account", 1), ("source_account", -1)):
                rows = (
                    txs.filter(**{f"{leg}__in": list(group_of)})
                    .values("month", leg)
                    .annotate(s=Sum("amount"))
                )
                for r in rows:
                    key = (r["month"], group_of[r[leg]])
                    delta[key] = delta.get(key, ZERO) + sign * r["s"]

            for month in months:
                for g in groups:
                    running[g] += delta.get((month, g), ZERO)
                    series[g].append(running[g])

        data = {
            "date_from": date_from,
            "date_to": date_to,
            "months": [m.strftime("%Y-%m") for m in months],
            "purposes": [
                {
                    "id": p.id,
                    "name": p.name,
                    "target_amount": p.target_amount,
                    "balances": series[("purpose", p.id)],
                }
                for p in purposes
            ],
            "liabilities": [
                {
                    "id": a.id,
                    "name": a.name,
                    "balances": series[("liability", a.id)],
                }
                for a in liabilities
                if a.is_active or any(series[("liability", a.id)])
            ],
        }
        return Response(PurposesHistoryReportSerializer(data).data)


def _add_months(month, n):
    """First day of the month `n` months after `month` (itself a first day)."""
    y, m = divmod(month.month - 1 + n, 12)
    return date(month.year + y, m + 1, 1)


def _wish_cost(item):
    """(effective cost, remaining to pay) of a wish annotated with `paid`.

    Done: the real price (what was paid) replaces the estimate; a wish ticked
    done without linked payments falls back to its estimate. Open: at least the
    estimate, more if payments already exceed it; remaining is what is left of
    the estimate."""
    if item.is_bought:
        return (item.paid if item.paid > 0 else item.amount), ZERO
    return max(item.amount, item.paid), max(item.amount - item.paid, ZERO)


class WishlistReportView(APIView):
    """The wishlist fund schedule over a rolling 12-month window starting at the
    current month — no configurable start month, like the budget's "current"
    plan.

    The current month is actual: opening = the funding purpose's balance at the
    start of the month, deposit / withdrawn = real money moved into / out of its
    accounts this month (transfers between its own accounts ignored). Later
    months are planned. Their deposit is the most recent amount set on or before
    the month (deposit_from_month says when):
      - "budget": a budget plan's amount for the wishlist's deposit
        subcategory; a month without its own plan inherits the plan in effect,
        as on the Budget page;
      - "manual": a WishlistDeposit entered for a month; it carries forward
        until the next plan or entry, and wins over a plan on the same month;
      - "none": nothing set yet, or the latest plan has no deposit line, so 0.
    Outflow = what is still to be paid for open items (estimate − linked
    payments). Unbought items from past months are overdue and roll into the
    current month. Payments already made are in the actuals (balance /
    withdrawn), so only the remainder is planned — nothing is counted twice.
    Totals use each wish's effective cost: the real paid price once done;
    monthly_average (totals / 12) is a reference for what to set aside, not an
    input to the schedule."""

    @extend_schema(responses=WishlistReportSerializer)
    def get(self, request):
        m0 = timezone.localdate().replace(day=1)
        m1 = _add_months(m0, 1)
        end = _add_months(m0, 12)  # exclusive

        wishlist = Wishlist.load()
        purpose = wishlist.purpose
        acc_ids = (
            list(Account.objects.filter(purpose=purpose).values_list("id", flat=True))
            if purpose
            else []
        )

        opening = current = deposit = withdrawn = ZERO
        if acc_ids:
            before = account_balances(before=m0)
            now = account_balances()
            opening = sum((before.get(i, ZERO) for i in acc_ids), ZERO)
            current = sum((now.get(i, ZERO) for i in acc_ids), ZERO)
            month_txs = Transaction.objects.filter(tx_date__gte=m0, tx_date__lt=m1)
            deposit = (
                month_txs.filter(destination_account__in=acc_ids)
                .exclude(source_account__in=acc_ids)
                .aggregate(s=Sum("amount"))["s"]
                or ZERO
            )
            withdrawn = (
                month_txs.filter(source_account__in=acc_ids)
                .exclude(destination_account__in=acc_ids)
                .aggregate(s=Sum("amount"))["s"]
                or ZERO
            )

        items = list(
            WishlistItem.objects.filter(
                Q(month__gte=m0, month__lt=end) | Q(month__lt=m0, is_bought=False)
            )
            .annotate(
                paid=Coalesce(
                    Sum("payments__amount"), ZERO, output_field=DecimalField()
                ),
                payment_count=Count("payments"),
            )
            .order_by("month", "name")
        )

        totals = {"need": ZERO, "want": ZERO}
        planned = {}  # month -> {"need", "want"} still to be paid
        item_rows = []
        for it in items:
            overdue = it.month < m0
            cost, remaining = _wish_cost(it)
            totals[it.kind] += cost
            if remaining:
                due = m0 if overdue else it.month
                bucket = planned.setdefault(due, {"need": ZERO, "want": ZERO})
                bucket[it.kind] += remaining
            item_rows.append(
                {
                    "id": it.id,
                    "name": it.name,
                    "month": it.month,
                    "amount": it.amount,
                    "kind": it.kind,
                    "note": it.note,
                    "is_bought": it.is_bought,
                    "is_overdue": overdue,
                    "paid": it.paid,
                    "remaining": remaining,
                    "payment_count": it.payment_count,
                }
            )
        totals["total"] = totals["need"] + totals["want"]
        average = {k: (v / 12).quantize(CENT) for k, v in totals.items()}

        planned_deposits = self._planned_deposits(wishlist, m0, end)

        months = []
        balance = opening
        for i in range(12):
            month = _add_months(m0, i)
            due = planned.get(month, {"need": ZERO, "want": ZERO})
            is_actual = i == 0
            planned_amount, source, from_month = planned_deposits[month]
            planned_deposit = None if source == "none" else planned_amount
            month_deposit = planned_amount
            if is_actual:
                month_deposit, source, from_month = deposit, "actual", None
            outflow = due["need"] + due["want"] + (withdrawn if is_actual else ZERO)
            closing = balance + month_deposit - outflow
            months.append(
                {
                    "month": month,
                    "opening": balance,
                    "deposit": month_deposit,
                    "withdrawn": withdrawn if is_actual else ZERO,
                    "need": due["need"],
                    "want": due["want"],
                    "outflow": outflow,
                    "closing": closing,
                    "is_actual": is_actual,
                    "deposit_source": source,
                    "deposit_from_month": from_month,
                    "planned_deposit": planned_deposit,
                }
            )
            balance = closing

        data = {
            "purpose": (
                {
                    "id": purpose.id,
                    "name": purpose.name,
                    "current_amount": current,
                    "account_ids": sorted(acc_ids),
                }
                if purpose
                else None
            ),
            "totals": totals,
            "monthly_average": average,
            "months": months,
            "items": item_rows,
            "overdue_count": sum(1 for r in item_rows if r["is_overdue"]),
        }
        return Response(WishlistReportSerializer(data).data)

    @staticmethod
    def _planned_deposits(wishlist, start, end):
        """month -> (deposit, source, from month) for the planned months in
        [start, end). See the class docstring for the rule."""
        # Every point where the deposit was set, oldest first: a budget plan
        # (its amount for the deposit line, None when it has no such line) or a
        # manual entry. On the same month a manual entry sorts after the plan,
        # so it wins.
        events = []
        if line := wishlist.deposit_subcategory_id:
            amounts = dict(
                BudgetItem.objects.filter(
                    budget_plan__month__lt=end, subcategory_id=line
                ).values_list("budget_plan__month", "amount")
            )
            events += [
                (month, 0, amounts.get(month), "budget")
                for month in BudgetPlan.objects.filter(month__lt=end).values_list(
                    "month", flat=True
                )
            ]
        events += [
            (month, 1, amount, "manual")
            for month, amount in WishlistDeposit.objects.filter(
                month__lt=end
            ).values_list("month", "amount")
        ]
        events.sort(key=lambda e: (e[0], e[1]))

        result = {}
        latest = None
        pending = iter(events)
        upcoming = next(pending, None)
        month = start
        while month < end:
            # Advance to the last event on or before this month.
            while upcoming and upcoming[0] <= month:
                latest = upcoming
                upcoming = next(pending, None)
            if latest and latest[2] is not None:
                result[month] = (latest[2], latest[3], latest[0])
            else:
                result[month] = (ZERO, "none", None)
            month = _add_months(month, 1)
        return result
