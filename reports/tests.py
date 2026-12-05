from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from transactions.models import Category, Subcategory, Transaction
from wallets.models import Account, Purpose


class OffBudgetReportTests(APITestCase):
    """Spending is on the on-budget boundary (like budget progress): a
    contribution into an off-budget fund is spend, anything spent back out of
    it is not. Uncategorised contributions show under "Transfers to funds".
    Cashflow instead tracks net worth: transfers are ignored, external flows on
    any account count."""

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

        # Contribution into the fund (categorised transfer) — spend.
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
        # Purpose-spend out of the fund — not spend (counted on the way in).
        Transaction.objects.create(
            source_account=cls.deposit,
            subcategory=cls.rent,
            tx_date="2026-07-20",
            amount="800.00",
        )

    def setUp(self):
        self.client.force_authenticate(self.user)

    def test_spending_counts_contribution_not_fund_spend(self):
        resp = self.client.get(reverse("report-spending"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        totals = {c["name"]: Decimal(str(c["total"])) for c in resp.data["categories"]}
        self.assertEqual(totals.get("Savings"), Decimal("1000.00"))
        # Housing shows only the checking rent; the 800 from the fund is excluded.
        self.assertEqual(totals.get("Housing"), Decimal("1500.00"))
        self.assertEqual(Decimal(str(resp.data["total"])), Decimal("2500.00"))

    def test_spending_lists_each_subcategory_once(self):
        """A subcategory used both for an expense and for a categorised
        contribution into a fund is one line, not one per destination account."""
        Transaction.objects.create(
            source_account=self.checking,
            subcategory=self.emergency,
            tx_date="2026-07-06",
            amount="40.00",
        )
        resp = self.client.get(reverse("report-spending"))
        savings = next(c for c in resp.data["categories"] if c["name"] == "Savings")
        self.assertEqual(
            [(s["id"], Decimal(str(s["total"]))) for s in savings["subcategories"]],
            [(self.emergency.id, Decimal("1040.00"))],
        )

    def test_spending_groups_uncategorised_fund_transfers(self):
        other_fund = Account.objects.create(
            name="Term deposit",
            type="savings",
            purpose=Purpose.objects.create(name="Rainy day", is_off_budget=True),
        )
        on_budget_savings = Account.objects.create(name="Savings", type="savings")
        # Uncategorised contribution into the fund — spend, grouped.
        Transaction.objects.create(
            source_account=self.checking,
            destination_account=self.deposit,
            tx_date="2026-07-10",
            amount="250.00",
        )
        # Fund → fund rollover — not spend.
        Transaction.objects.create(
            source_account=self.deposit,
            destination_account=other_fund,
            tx_date="2026-07-11",
            amount="300.00",
        )
        # Plain move to an on-budget account — not spend.
        Transaction.objects.create(
            source_account=self.checking,
            destination_account=on_budget_savings,
            tx_date="2026-07-12",
            amount="400.00",
        )

        resp = self.client.get(reverse("report-spending"))
        categories = {c["name"]: c for c in resp.data["categories"]}
        group = categories["Transfers to funds"]
        self.assertEqual((group["id"], group["kind"]), (0, "transfer"))
        self.assertEqual(
            [
                (s["id"], s["name"], Decimal(str(s["total"])))
                for s in group["subcategories"]
            ],
            [(-self.deposit.id, "Deposit", Decimal("250.00"))],
        )
        # Listed after the real categories.
        self.assertEqual(resp.data["categories"][-1]["name"], "Transfers to funds")
        self.assertEqual(Decimal(str(resp.data["total"])), Decimal("2750.00"))

        monthly = self.client.get(reverse("report-spending-monthly")).data
        july = monthly["months"][0]
        self.assertEqual(Decimal(str(july["total"])), Decimal("2750.00"))
        self.assertIn(
            (0, Decimal("250.00")),
            [(c["id"], Decimal(str(c["total"]))) for c in july["categories"]],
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

        self.assertEqual(
            [(c["name"], Decimal(str(c["total"]))) for c in resp.data["categories"]],
            [("Housing", Decimal("3000.00")), ("Savings", Decimal("1000.00"))],
        )
        months = {m["month"]: m for m in resp.data["months"]}
        self.assertEqual(list(months), ["2026-07", "2026-08"])
        self.assertEqual(Decimal(str(months["2026-07"]["total"])), Decimal("2500.00"))
        self.assertEqual(Decimal(str(months["2026-08"]["total"])), Decimal("1500.00"))

    def test_spending_monthly_respects_date_range(self):
        resp = self.client.get(
            reverse("report-spending-monthly"),
            {"date_from": "2026-07-03", "date_to": "2026-07-31"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data["months"]), 1)
        # Only the contribution on the 5th; the fund-spend on the 20th is excluded.
        self.assertEqual(
            Decimal(str(resp.data["months"][0]["total"])), Decimal("1000.00")
        )

    def test_spending_daily_breaks_down_by_day_and_category(self):
        resp = self.client.get(
            reverse("report-spending-daily"),
            {"date_from": "2026-07-01", "date_to": "2026-07-31"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        days = {d["date"]: Decimal(str(d["total"])) for d in resp.data["days"]}
        # Rent on the 2nd and the contribution on the 5th; the fund-spend on the
        # 20th was counted on the way in.
        self.assertEqual(
            days, {"2026-07-02": Decimal("1500.00"), "2026-07-05": Decimal("1000.00")}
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
