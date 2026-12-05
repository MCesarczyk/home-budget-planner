from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from transactions.models import Category, Subcategory, Transaction
from wallets.models import Account, Purpose


class OffBudgetReportTests(APITestCase):
    """Spending and cashflow both track real money leaving: external flows on
    any account (off-budget ones too) count, transfers between own accounts —
    including contributions into an off-budget fund — do not. The off-budget
    exclusion is a budget-progress concern only."""

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        savings = Category.objects.create(name="Savings", kind=Category.Kind.EXPENSE)
        housing = Category.objects.create(name="Housing", kind=Category.Kind.EXPENSE)
        cls.emergency = Subcategory.objects.create(
            category=savings, name="Emergency fund"
        )
        cls.rent = Subcategory.objects.create(category=housing, name="Rent")

        cls.checking = Account.objects.create(name="Checking", type="checking")
        fund = Purpose.objects.create(name="Emergency fund", is_off_budget=True)
        cls.deposit = Account.objects.create(
            name="Deposit", type="savings", purpose=fund
        )

        # Contribution into the fund (transfer) — not spend.
        Transaction.objects.create(
            source_account=cls.checking,
            destination_account=cls.deposit,
            subcategory=cls.emergency,
            tx_date="2026-07-05",
            amount="1000.00",
        )
        # Normal expense — spend.
        Transaction.objects.create(
            source_account=cls.checking,
            subcategory=cls.rent,
            tx_date="2026-07-02",
            amount="1500.00",
        )
        # Purpose-spend out of the fund — spend.
        Transaction.objects.create(
            source_account=cls.deposit,
            subcategory=cls.rent,
            tx_date="2026-07-20",
            amount="800.00",
        )

    def setUp(self):
        self.client.force_authenticate(self.user)

    def test_spending_counts_fund_spend_not_contribution(self):
        resp = self.client.get(reverse("report-spending"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        totals = {c["name"]: Decimal(str(c["total"])) for c in resp.data["categories"]}
        # The contribution is a transfer between own accounts — not spending.
        self.assertNotIn("Savings", totals)
        # Housing includes the checking rent and the 800 paid from the fund.
        self.assertEqual(totals.get("Housing"), Decimal("2300.00"))
        self.assertEqual(Decimal(str(resp.data["total"])), Decimal("2300.00"))

        # Matches the cashflow expense total — the whole picture of money spent.
        cashflow = self.client.get(reverse("report-cashflow")).data
        self.assertEqual(
            Decimal(str(resp.data["total"])),
            Decimal(str(cashflow["totals"]["expense"])),
        )

    def test_spending_monthly_breaks_down_by_month_and_category(self):
        Transaction.objects.create(
            source_account=self.checking,
            subcategory=self.rent,
            tx_date="2026-08-02",
            amount="1500.00",
        )
        resp = self.client.get(reverse("report-spending-monthly"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        # Only Housing — the fund contribution is a transfer, not spending.
        self.assertEqual(
            [(c["name"], Decimal(str(c["total"]))) for c in resp.data["categories"]],
            [("Housing", Decimal("3800.00"))],
        )
        housing_id = resp.data["categories"][0]["id"]
        months = {m["month"]: m for m in resp.data["months"]}
        self.assertEqual(list(months), ["2026-07", "2026-08"])
        self.assertEqual(Decimal(str(months["2026-07"]["total"])), Decimal("2300.00"))
        self.assertEqual(
            [
                (c["id"], Decimal(str(c["total"])))
                for c in months["2026-07"]["categories"]
            ],
            [(housing_id, Decimal("2300.00"))],
        )
        self.assertEqual(Decimal(str(months["2026-08"]["total"])), Decimal("1500.00"))

    def test_spending_monthly_respects_date_range(self):
        resp = self.client.get(
            reverse("report-spending-monthly"),
            {"date_from": "2026-07-10", "date_to": "2026-07-31"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data["months"]), 1)
        self.assertEqual(
            Decimal(str(resp.data["months"][0]["total"])), Decimal("800.00")
        )

    def test_spending_daily_breaks_down_by_day_and_category(self):
        resp = self.client.get(
            reverse("report-spending-daily"),
            {"date_from": "2026-07-01", "date_to": "2026-07-31"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        days = {d["date"]: Decimal(str(d["total"])) for d in resp.data["days"]}
        # Rent on the 2nd and fund-spend on the 20th; the contribution on the
        # 5th is a transfer, so that day has no spending.
        self.assertEqual(
            days, {"2026-07-02": Decimal("1500.00"), "2026-07-20": Decimal("800.00")}
        )
        self.assertEqual(
            [(c["name"], Decimal(str(c["total"]))) for c in resp.data["categories"]],
            [("Housing", Decimal("2300.00"))],
        )

    def test_cashflow_tracks_net_worth_not_budget(self):
        """Cashflow ignores the contribution (a transfer — net worth unchanged)
        and counts the fund spend (money really left), so net == Δ net worth."""
        resp = self.client.get(reverse("report-cashflow"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        totals = resp.data["totals"]
        self.assertEqual(Decimal(str(totals["expense"])), Decimal("2300.00"))
        self.assertEqual(Decimal(str(totals["income"])), Decimal("0.00"))
        self.assertEqual(Decimal(str(totals["net"])), Decimal("-2300.00"))

        # Net equals the change in net worth (opening balances are zero here).
        nw = self.client.get(reverse("report-net-worth")).data
        self.assertEqual(Decimal(str(totals["net"])), Decimal(str(nw["net_worth"])))

    def test_cashflow_counts_income_into_off_budget_account(self):
        interest = Subcategory.objects.create(
            category=Category.objects.create(
                name="Interest", kind=Category.Kind.INCOME
            ),
            name="Deposit interest",
        )
        Transaction.objects.create(
            destination_account=self.deposit,
            subcategory=interest,
            tx_date="2026-07-31",
            amount="12.50",
        )
        resp = self.client.get(reverse("report-cashflow"))
        self.assertEqual(Decimal(str(resp.data["totals"]["income"])), Decimal("12.50"))
