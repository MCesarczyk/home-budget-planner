from decimal import Decimal

from django.db.models import Q, Sum
from django.db.models.functions import TruncDay, TruncMonth
from django.utils.dateparse import parse_date
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from transactions.aggregation import (
    net_worth_flow_predicates,
    off_budget_account_ids,
)
from transactions.models import Transaction
from wallets.models import Account, Purpose

from .serializers import (
    CashflowReportSerializer,
    NetWorthSerializer,
    PurposesReportSerializer,
    SpendingDailyReportSerializer,
    SpendingMonthlyReportSerializer,
    SpendingReportSerializer,
)

ZERO = Decimal("0")

# Synthetic spending group for uncategorised transfers out of checking into the
# user's own accounts (savings, investments, loan / mortgage payments).
# Real category ids start at 1, so 0 cannot collide; its "subcategories" are the
# destination accounts, keyed by the negated account id for the same reason.
OWN_TRANSFERS = {"id": 0, "name": "Transfers to own accounts", "kind": "transfer"}

_DATE_PARAMS = [
    OpenApiParameter(
        "date_from", OpenApiTypes.DATE, description="Inclusive lower bound on tx_date."
    ),
    OpenApiParameter(
        "date_to", OpenApiTypes.DATE, description="Inclusive upper bound on tx_date."
    ),
]


def account_balances():
    """Return {account_id: balance} in a constant number of queries (no N+1).

    balance = opening_balance + Σ(incoming) − Σ(outgoing), matching
    Account.balance but computed in bulk."""
    incoming = {
        r["destination_account"]: r["s"]
        for r in Transaction.objects.filter(destination_account__isnull=False)
        .values("destination_account")
        .annotate(s=Sum("amount"))
    }
    outgoing = {
        r["source_account"]: r["s"]
        for r in Transaction.objects.filter(source_account__isnull=False)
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
    """Actual spending: money that left the everyday (checking) money.

    Counts (with `affects_cashflow`):
    - an external purchase or bill (source only) from ANY account, off-budget
      funds included — spending out of a fund is when that money is spent;
    - a transfer out of a checking account to any own account that is not an
      off-budget fund — savings, investments, loan or mortgage payments, which
      the user treats as paying themselves.
    Not counted: moving money into an off-budget fund (only set aside) and
    transfers that don't start in checking (savings → checking, fund → checking,
    fund → fund). Budget progress keeps the off-budget boundary instead.

    Ordinary expenses are always categorised; a counted transfer may not be,
    and is then reported under OWN_TRANSFERS (see `_spending_labels`)."""
    external = Q(source_account__isnull=False, destination_account__isnull=True)
    from_checking = Q(
        source_account__type=Account.Type.CHECKING, destination_account__isnull=False
    ) & ~Q(destination_account__in=off_budget_account_ids())
    qs = Transaction.objects.filter(external | from_checking, affects_cashflow=True)
    if date_from:
        qs = qs.filter(tx_date__gte=date_from)
    if date_to:
        qs = qs.filter(tx_date__lte=date_to)
    return qs


# Fields `_spending_labels` needs from each grouped row.
_LABEL_FIELDS = (
    "subcategory__id",
    "subcategory__name",
    "subcategory__category__id",
    "subcategory__category__name",
    "subcategory__category__kind",
    "destination_account__id",
    "destination_account__name",
)


def _spending_labels(row):
    """(category, subcategory) dicts for a grouped spending row: the real ones,
    or OWN_TRANSFERS → destination account for an uncategorised transfer."""
    if row["subcategory__id"] is None:
        return OWN_TRANSFERS, {
            "id": -row["destination_account__id"],
            "name": row["destination_account__name"],
        }
    return (
        {
            "id": row["subcategory__category__id"],
            "name": row["subcategory__category__name"],
            "kind": row["subcategory__category__kind"],
        },
        {"id": row["subcategory__id"], "name": row["subcategory__name"]},
    )


class SpendingView(APIView):
    """Actual spending grouped by category (with subcategory breakdown) — see
    `_spending_queryset` for what counts. Uncategorised transfers to own
    accounts are grouped under "Transfers to own accounts", one line per
    destination account."""

    @extend_schema(parameters=_DATE_PARAMS, responses=SpendingReportSerializer)
    def get(self, request):
        date_from, date_to = _date_bounds(request)
        qs = _spending_queryset(date_from, date_to)

        rows = (
            qs.values(*_LABEL_FIELDS)
            .annotate(total=Sum("amount"))
            .order_by("subcategory__category__name", "subcategory__name")
        )

        # Rows also carry the destination account (it labels the synthetic
        # transfers group), so one subcategory can span several rows — e.g. an
        # expense and a categorised transfer to savings. Merge them per
        # subcategory.
        categories = {}
        for r in rows:
            category, subcategory = _spending_labels(r)
            cat = categories.setdefault(
                category["id"], {**category, "total": ZERO, "subcategories": {}}
            )
            sub = cat["subcategories"].setdefault(
                subcategory["id"], {**subcategory, "total": ZERO}
            )
            sub["total"] += r["total"]
            cat["total"] += r["total"]
        for cat in categories.values():
            cat["subcategories"] = list(cat["subcategories"].values())

        # Real categories alphabetically, the synthetic group last.
        categories = dict(
            sorted(categories.items(), key=lambda kv: kv[0] == OWN_TRANSFERS["id"])
        )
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
    total, categories: [{id, total}]}` — carrying only the categories it has."""
    rows = (
        qs.annotate(period=trunc("tx_date"))
        .values("period", *_LABEL_FIELDS)
        .annotate(total=Sum("amount"))
        .order_by("period", "subcategory__category__name")
    )

    categories = {}
    periods = {}
    for r in rows:
        category, _ = _spending_labels(r)
        cid = category["id"]
        cat = categories.setdefault(
            cid, {"id": cid, "name": category["name"], "total": ZERO}
        )
        cat["total"] += r["total"]

        label = r["period"].strftime(fmt)
        period = periods.setdefault(
            label, {key: label, "total": ZERO, "categories": {}}
        )
        # Rows are per subcategory / destination account: sum them per category.
        period["categories"][cid] = period["categories"].get(cid, ZERO) + r["total"]
        period["total"] += r["total"]

    for period in periods.values():
        period["categories"] = [
            {"id": cid, "total": total} for cid, total in period["categories"].items()
        ]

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
