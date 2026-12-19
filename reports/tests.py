from datetime import date
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from budgets.models import BudgetItem, BudgetPlan
from transactions.models import Category, Subcategory, Transaction
from wallets.models import Account, Purpose
from wishlist.models import Wishlist, WishlistDeposit, WishlistItem


class OffBudgetReportTests(APITestCase):
    """Spending is actual spending: purchases from any account (off-budget funds
    included) plus categorised transfers out of checking to own accounts —
    except into an off-budget fund, which only sets money aside. Uncategorised
    transfers never count. Cashflow instead tracks net worth: transfers are
    ignored, external flows on any account count."""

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

        # Contribution into the fund (categorised transfer) — set aside, not spend.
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
        # Purpose-spend out of the fund — spend (the money actually leaves).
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
        # The contribution into the off-budget fund is only set aside.
        self.assertNotIn("Savings", totals)
        # Housing: the checking rent and the 800 paid out of the fund.
        self.assertEqual(totals.get("Housing"), Decimal("2300.00"))
        self.assertEqual(Decimal(str(resp.data["total"])), Decimal("2300.00"))

    def test_spending_lists_each_subcategory_once(self):
        """A subcategory used both for an expense and for a categorised transfer
        to own savings is one line, not one per destination account."""
        savings = Account.objects.create(name="Savings acct", type="savings")
        Transaction.objects.create(
            source_account=self.checking,
            destination_account=savings,
            subcategory=self.emergency,
            tx_date="2026-07-06",
            amount="300.00",
        )
        Transaction.objects.create(
            source_account=self.checking,
            subcategory=self.emergency,
            tx_date="2026-07-07",
            amount="40.00",
        )
        resp = self.client.get(reverse("report-spending"))
        savings_cat = next(c for c in resp.data["categories"] if c["name"] == "Savings")
        self.assertEqual(
            [(s["id"], Decimal(str(s["total"]))) for s in savings_cat["subcategories"]],
            [(self.emergency.id, Decimal("340.00"))],
        )

    def test_spending_counts_only_categorised_transfers(self):
        savings = Account.objects.create(name="Savings acct", type="savings")
        mortgage = Account.objects.create(name="Mortgage", type="liability")
        other_fund = Account.objects.create(
            name="Term deposit",
            type="savings",
            purpose=Purpose.objects.create(name="Rainy day", is_off_budget=True),
        )
        overpayment = Subcategory.objects.create(
            category=Category.objects.create(name="Debt", kind=Category.Kind.EXPENSE),
            name="Mortgage overpayment",
        )
        # Counted: categorised transfer out of checking to an own account.
        Transaction.objects.create(
            source_account=self.checking,
            destination_account=mortgage,
            subcategory=overpayment,
            tx_date="2026-07-11",
            amount="500.00",
        )
        # Not counted: uncategorised transfers, and ones not starting in checking.
        for source, destination, amount in [
            (self.checking, savings, "400.00"),
            (self.checking, mortgage, "450.00"),
            (savings, self.checking, "200.00"),
            (self.deposit, self.checking, "300.00"),
            (self.deposit, other_fund, "250.00"),
        ]:
            Transaction.objects.create(
                source_account=source,
                destination_account=destination,
                tx_date="2026-07-12",
                amount=amount,
            )

        resp = self.client.get(reverse("report-spending"))
        totals = {c["name"]: Decimal(str(c["total"])) for c in resp.data["categories"]}
        self.assertEqual(
            totals, {"Debt": Decimal("500.00"), "Housing": Decimal("2300.00")}
        )
        self.assertEqual(Decimal(str(resp.data["total"])), Decimal("2800.00"))

        monthly = self.client.get(reverse("report-spending-monthly")).data
        self.assertEqual(
            Decimal(str(monthly["months"][0]["total"])), Decimal("2800.00")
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
            [("Housing", Decimal("3800.00"))],
        )
        months = {m["month"]: m for m in resp.data["months"]}
        self.assertEqual(list(months), ["2026-07", "2026-08"])
        self.assertEqual(Decimal(str(months["2026-07"]["total"])), Decimal("2300.00"))
        self.assertEqual(Decimal(str(months["2026-08"]["total"])), Decimal("1500.00"))

    def test_spending_monthly_respects_date_range(self):
        resp = self.client.get(
            reverse("report-spending-monthly"),
            {"date_from": "2026-07-03", "date_to": "2026-07-31"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(resp.data["months"]), 1)
        # Only the fund-spend on the 20th; the contribution on the 5th is excluded.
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
        # 5th was only set aside.
        self.assertEqual(
            days, {"2026-07-02": Decimal("1500.00"), "2026-07-20": Decimal("800.00")}
        )

    def test_spending_breakdown_splits_categories_by_subcategory(self):
        utilities = Subcategory.objects.create(
            category=self.rent.category, name="Utilities"
        )
        Transaction.objects.create(
            source_account=self.checking,
            subcategory=utilities,
            tx_date="2026-07-25",
            amount="120.00",
        )
        resp = self.client.get(reverse("report-spending-monthly"))
        [housing] = resp.data["months"][0]["categories"]
        self.assertEqual(Decimal(str(housing["total"])), Decimal("2420.00"))
        self.assertEqual(
            sorted(
                (s["id"], Decimal(str(s["total"]))) for s in housing["subcategories"]
            ),
            sorted(
                [
                    (self.rent.id, Decimal("2300.00")),
                    (utilities.id, Decimal("120.00")),
                ]
            ),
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


class WishlistReportTests(APITestCase):
    """Rolling 12-month fund schedule, frozen at 2026-11-15 (window Nov 2026 –
    Oct 2027)."""

    TODAY = date(2026, 11, 15)

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        cls.checking = Account.objects.create(name="Checking", type="checking")
        cls.fund = Purpose.objects.create(name="Irregular", is_off_budget=True)
        cls.acc_a = Account.objects.create(
            name="Fund A", type="savings", purpose=cls.fund, opening_balance="1000"
        )
        cls.acc_b = Account.objects.create(
            name="Fund B", type="savings", purpose=cls.fund
        )
        # Before the window: lands in the opening balance.
        Transaction.objects.create(
            source_account=cls.checking,
            destination_account=cls.acc_a,
            tx_date="2026-10-10",
            amount="500.00",
        )
        # Current month actuals: 300 in, 100 out, 50 moved A -> B (ignored).
        Transaction.objects.create(
            source_account=cls.checking,
            destination_account=cls.acc_b,
            tx_date="2026-11-03",
            amount="300.00",
        )
        gifts = Category.objects.create(name="Gifts", kind=Category.Kind.EXPENSE)
        Transaction.objects.create(
            source_account=cls.acc_a,
            subcategory=Subcategory.objects.create(category=gifts, name="Birthday"),
            tx_date="2026-11-05",
            amount="100.00",
        )
        Transaction.objects.create(
            source_account=cls.acc_a,
            destination_account=cls.acc_b,
            tx_date="2026-11-06",
            amount="50.00",
        )

    def setUp(self):
        self.client.force_authenticate(self.user)
        patcher = mock.patch(
            "reports.views.timezone.localdate", return_value=self.TODAY
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def _fund(self):
        wl = Wishlist.load()
        wl.purpose = self.fund
        wl.save()

    def _get(self):
        resp = self.client.get(reverse("report-wishlist"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        return resp.data

    def test_without_purpose_runs_from_zero(self):
        WishlistItem.objects.create(name="Bike", month="2027-01-01", amount="1200")
        data = self._get()
        self.assertIsNone(data["purpose"])
        self.assertEqual(len(data["months"]), 12)
        m0 = data["months"][0]
        self.assertEqual(m0["month"], "2026-11-01")
        self.assertTrue(m0["is_actual"])
        self.assertEqual(m0["opening"], "0.00")
        self.assertEqual(m0["deposit"], "0.00")
        self.assertEqual(data["months"][-1]["month"], "2027-10-01")

    def test_current_month_uses_actuals(self):
        self._fund()
        data = self._get()
        self.assertEqual(data["purpose"]["current_amount"], "1700.00")
        self.assertEqual(
            data["purpose"]["account_ids"], sorted([self.acc_a.id, self.acc_b.id])
        )
        m0 = data["months"][0]
        self.assertEqual(m0["opening"], "1500.00")
        self.assertEqual(m0["deposit"], "300.00")
        self.assertEqual(m0["withdrawn"], "100.00")
        self.assertEqual(m0["outflow"], "100.00")
        self.assertEqual(m0["closing"], "1700.00")

    def test_planned_months_use_unbought_items(self):
        self._fund()
        WishlistItem.objects.create(
            name="Orthodontist", month="2026-12-01", amount="12000", kind="need"
        )
        WishlistItem.objects.create(
            name="Espresso", month="2027-02-01", amount="1700", kind="want"
        )
        WishlistItem.objects.create(
            name="Trainer",
            month="2027-02-01",
            amount="2000",
            kind="want",
            is_bought=True,
        )
        data = self._get()
        self.assertEqual(data["totals"]["need"], "12000.00")
        self.assertEqual(data["totals"]["want"], "3700.00")
        self.assertEqual(data["totals"]["total"], "15700.00")
        self.assertEqual(data["monthly_average"]["total"], "1308.33")

        dec, jan, feb = data["months"][1], data["months"][2], data["months"][3]
        self.assertFalse(dec["is_actual"])
        self.assertEqual(dec["opening"], "1700.00")
        # No budget line and no manual amount: nothing deposited.
        self.assertEqual(dec["deposit"], "0.00")
        self.assertEqual(dec["deposit_source"], "none")
        self.assertEqual(dec["need"], "12000.00")
        # Shortfall carries forward as a negative balance.
        self.assertEqual(dec["closing"], "-10300.00")
        self.assertEqual(jan["opening"], "-10300.00")
        self.assertEqual(jan["closing"], "-10300.00")
        # Bought trainer is not planned outflow again.
        self.assertEqual(feb["want"], "1700.00")
        self.assertEqual(feb["outflow"], "1700.00")

    def test_overdue_unbought_rolls_into_current_month(self):
        self._fund()
        WishlistItem.objects.create(name="Vet", month="2026-08-01", amount="400")
        WishlistItem.objects.create(
            name="Old bought", month="2026-07-01", amount="999", is_bought=True
        )
        WishlistItem.objects.create(name="Too far", month="2027-11-01", amount="5000")
        data = self._get()
        self.assertEqual(data["overdue_count"], 1)
        self.assertEqual([i["name"] for i in data["items"]], ["Vet"])
        self.assertTrue(data["items"][0]["is_overdue"])
        m0 = data["months"][0]
        self.assertEqual(m0["need"], "400.00")
        self.assertEqual(m0["outflow"], "500.00")  # 100 withdrawn + 400 overdue
        self.assertEqual(data["totals"]["total"], "400.00")

    def _payment(self, wish, amount, tx_date="2026-11-10"):
        gear = Category.objects.get_or_create(name="Gear", kind=Category.Kind.EXPENSE)[
            0
        ]
        sub = Subcategory.objects.get_or_create(category=gear, name="Gadgets")[0]
        Transaction.objects.create(
            source_account=self.acc_a,
            subcategory=sub,
            tx_date=tx_date,
            amount=amount,
            wishlist_item=wish,
        )

    def test_partial_payment_plans_only_the_remainder(self):
        self._fund()
        wish = WishlistItem.objects.create(
            name="Bike", month="2026-11-01", amount="1200", kind="want"
        )
        self._payment(wish, "500.00")
        data = self._get()
        row = data["items"][0]
        self.assertEqual(row["paid"], "500.00")
        self.assertEqual(row["remaining"], "700.00")
        self.assertEqual(row["payment_count"], 1)
        m0 = data["months"][0]
        # 100 (fixture) + 500 paid are actual; only 700 is still planned.
        self.assertEqual(m0["withdrawn"], "600.00")
        self.assertEqual(m0["want"], "700.00")
        self.assertEqual(m0["outflow"], "1300.00")
        self.assertEqual(data["totals"]["total"], "1200.00")

    def test_done_wish_uses_real_price(self):
        self._fund()
        wish = WishlistItem.objects.create(
            name="Bike", month="2026-12-01", amount="1200", is_bought=True
        )
        self._payment(wish, "800.00")
        self._payment(wish, "500.00")
        data = self._get()
        self.assertEqual(data["totals"]["total"], "1300.00")
        self.assertEqual(data["items"][0]["remaining"], "0.00")
        self.assertEqual(data["months"][1]["outflow"], "0.00")

    def test_done_wish_without_payments_keeps_estimate(self):
        self._fund()
        WishlistItem.objects.create(
            name="Gift", month="2026-12-01", amount="300", is_bought=True
        )
        data = self._get()
        self.assertEqual(data["totals"]["total"], "300.00")
        self.assertEqual(data["months"][1]["outflow"], "0.00")

    def test_overpaid_open_wish_counts_paid(self):
        self._fund()
        wish = WishlistItem.objects.create(
            name="Bike", month="2026-12-01", amount="1000"
        )
        self._payment(wish, "1100.00")
        data = self._get()
        self.assertEqual(data["totals"]["total"], "1100.00")
        self.assertEqual(data["items"][0]["remaining"], "0.00")

    # --- planned deposits -------------------------------------------------
    def _deposit_line(self):
        savings = Category.objects.create(name="Savings", kind=Category.Kind.EXPENSE)
        line = Subcategory.objects.create(category=savings, name="Wishlist")
        wl = Wishlist.load()
        wl.deposit_subcategory = line
        wl.save()
        return line

    def _plan(self, month):
        return BudgetPlan.objects.create(month=month)

    def _rows(self):
        return {r["month"]: r for r in self._get()["months"]}

    def test_current_month_deposit_is_actual(self):
        self._fund()
        row = self._get()["months"][0]
        self.assertEqual(row["deposit_source"], "actual")
        self.assertIsNone(row["deposit_from_month"])
        self.assertIsNone(row["planned_deposit"])

    def test_planned_deposit_includes_current_month(self):
        self._fund()
        WishlistDeposit.objects.create(month="2026-10-01", amount="250")
        rows = self._get()["months"]
        # The current month keeps its actual deposit but reports the plan.
        self.assertEqual(rows[0]["deposit"], "300.00")
        self.assertEqual(rows[0]["planned_deposit"], "250.00")
        self.assertEqual(rows[1]["deposit"], "250.00")
        self.assertEqual(rows[1]["planned_deposit"], "250.00")

    def test_budget_plan_in_effect_sets_deposit(self):
        self._fund()
        line = self._deposit_line()
        plan = self._plan("2026-10-01")
        BudgetItem.objects.create(budget_plan=plan, subcategory=line, amount="400")
        rows = self._rows()
        # October's plan is still in effect for every planned month.
        for month in ("2026-12-01", "2027-10-01"):
            self.assertEqual(rows[month]["deposit"], "400.00")
            self.assertEqual(rows[month]["deposit_source"], "budget")
            self.assertEqual(rows[month]["deposit_from_month"], "2026-10-01")
        self.assertEqual(rows["2026-12-01"]["closing"], "2100.00")

    def test_manual_and_budget_amounts_carry_forward_latest_first(self):
        self._fund()
        line = self._deposit_line()
        BudgetItem.objects.create(
            budget_plan=self._plan("2026-12-01"), subcategory=line, amount="400"
        )
        self._plan("2027-03-01")  # no wishlist line from March on
        WishlistDeposit.objects.create(month="2027-03-01", amount="150")
        # A manual amount overrides the plan in effect and carries forward.
        WishlistDeposit.objects.create(month="2027-01-01", amount="999")
        rows = self._rows()
        self.assertEqual(rows["2026-12-01"]["deposit"], "400.00")
        self.assertEqual(rows["2026-12-01"]["deposit_source"], "budget")
        self.assertEqual(rows["2027-01-01"]["deposit"], "999.00")
        self.assertEqual(rows["2027-01-01"]["deposit_source"], "manual")
        self.assertEqual(rows["2027-02-01"]["deposit"], "999.00")
        self.assertEqual(rows["2027-02-01"]["deposit_source"], "manual")
        self.assertEqual(rows["2027-02-01"]["deposit_from_month"], "2027-01-01")
        # On the same month, the manual entry wins over the plan.
        self.assertEqual(rows["2027-03-01"]["deposit"], "150.00")
        self.assertEqual(rows["2027-04-01"]["deposit"], "150.00")
        self.assertEqual(rows["2027-04-01"]["deposit_from_month"], "2027-03-01")

    def test_later_plan_takes_over_from_manual(self):
        self._fund()
        line = self._deposit_line()
        WishlistDeposit.objects.create(month="2027-01-01", amount="999")
        BudgetItem.objects.create(
            budget_plan=self._plan("2027-04-01"), subcategory=line, amount="300"
        )
        self._plan("2027-07-01")  # a plan without the deposit line
        rows = self._rows()
        self.assertEqual(rows["2026-12-01"]["deposit_source"], "none")
        self.assertEqual(rows["2027-03-01"]["deposit"], "999.00")
        self.assertEqual(rows["2027-04-01"]["deposit"], "300.00")
        self.assertEqual(rows["2027-04-01"]["deposit_source"], "budget")
        self.assertEqual(rows["2027-06-01"]["deposit"], "300.00")
        self.assertEqual(rows["2027-07-01"]["deposit"], "0.00")
        self.assertEqual(rows["2027-07-01"]["deposit_source"], "none")

    def test_manual_entry_before_the_window_carries_in(self):
        self._fund()
        WishlistDeposit.objects.create(month="2026-09-01", amount="75")
        rows = self._rows()
        self.assertEqual(rows["2026-12-01"]["deposit"], "75.00")
        self.assertEqual(rows["2026-12-01"]["deposit_from_month"], "2026-09-01")

    def test_without_deposit_line_budget_is_ignored(self):
        self._fund()
        savings = Category.objects.create(name="Savings", kind=Category.Kind.EXPENSE)
        other = Subcategory.objects.create(category=savings, name="Index fund")
        BudgetItem.objects.create(
            budget_plan=self._plan("2026-10-01"), subcategory=other, amount="400"
        )
        WishlistDeposit.objects.create(month="2027-02-01", amount="0")
        rows = self._rows()
        self.assertEqual(rows["2026-12-01"]["deposit_source"], "none")
        # An explicit 0 is "manual", not "none".
        self.assertEqual(rows["2027-02-01"]["deposit"], "0.00")
        self.assertEqual(rows["2027-02-01"]["deposit_source"], "manual")


class PurposesHistoryReportTests(APITestCase):
    """Month-end balance of each purpose: opening balances and earlier
    transactions seed the first month, every month in range is present (gaps
    carry the balance forward), and transfers within a purpose cancel out."""

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        cls.checking = Account.objects.create(name="Checking", type="checking")
        cls.fund = Purpose.objects.create(name="Emergency fund", target_amount="5000")
        cls.vacation = Purpose.objects.create(name="Vacation")
        Purpose.objects.create(name="Unused")  # no accounts — omitted
        cls.deposit = Account.objects.create(
            name="Deposit", type="savings", purpose=cls.fund, opening_balance="100"
        )
        cls.broker = Account.objects.create(
            name="Broker", type="investment", purpose=cls.fund
        )
        cls.trip = Account.objects.create(
            name="Trip", type="savings", purpose=cls.vacation
        )

        travel = Subcategory.objects.create(
            category=Category.objects.create(name="Travel", kind=Category.Kind.EXPENSE),
            name="Flights",
        )

        def tx(src, dst, day, amount):
            Transaction.objects.create(
                source_account=src,
                destination_account=dst,
                subcategory=None if dst else travel,
                tx_date=day,
                amount=amount,
            )

        tx(cls.checking, cls.deposit, "2026-05-10", "1000.00")
        tx(cls.checking, cls.trip, "2026-05-20", "300.00")
        # Within the fund: its total does not change.
        tx(cls.deposit, cls.broker, "2026-06-03", "400.00")
        # Nothing in July; August spends from the trip account.
        tx(cls.trip, None, "2026-08-15", "120.00")

        # A loan paid down from checking in June.
        cls.loan = Account.objects.create(
            name="Car loan", type="liability", opening_balance="-2000"
        )
        tx(cls.checking, cls.loan, "2026-06-10", "500.00")
        # Paid off long ago and closed — omitted.
        Account.objects.create(name="Old loan", type="liability", is_active=False)

    def setUp(self):
        self.client.force_authenticate(self.user)

    def _get(self, **params):
        resp = self.client.get(reverse("report-purposes-history"), params)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        series = {
            p["name"]: [Decimal(str(b)) for b in p["balances"]]
            for p in resp.data["purposes"]
        }
        return resp.data["months"], series

    def test_month_end_balances_without_gaps(self):
        months, series = self._get(date_to="2026-08-31")
        self.assertEqual(months, ["2026-05", "2026-06", "2026-07", "2026-08"])
        self.assertEqual(set(series), {"Emergency fund", "Vacation"})
        self.assertEqual(
            series["Emergency fund"], [Decimal("1100.00")] * 4
        )  # opening 100 + 1000; the internal transfer nets out
        self.assertEqual(
            series["Vacation"],
            [
                Decimal("300.00"),
                Decimal("300.00"),
                Decimal("300.00"),
                Decimal("180.00"),
            ],
        )

    def test_liabilities_are_their_own_series(self):
        resp = self.client.get(
            reverse("report-purposes-history"), {"date_to": "2026-07-31"}
        )
        liabilities = {
            row["name"]: [Decimal(str(b)) for b in row["balances"]]
            for row in resp.data["liabilities"]
        }
        self.assertEqual(
            liabilities,
            {
                "Car loan": [
                    Decimal("-2000.00"),
                    Decimal("-1500.00"),
                    Decimal("-1500.00"),
                ]
            },
        )

    def test_range_start_is_seeded_with_earlier_history(self):
        months, series = self._get(date_from="2026-07-01", date_to="2026-08-31")
        self.assertEqual(months, ["2026-07", "2026-08"])
        self.assertEqual(series["Vacation"], [Decimal("300.00"), Decimal("180.00")])
        self.assertEqual(series["Emergency fund"], [Decimal("1100.00")] * 2)

    def test_defaults_run_through_the_current_month(self):
        with mock.patch(
            "reports.views.timezone.localdate", return_value=date(2026, 9, 12)
        ):
            months, series = self._get()
        self.assertEqual(months[0], "2026-05")
        self.assertEqual(months[-1], "2026-09")
        self.assertEqual(series["Vacation"][-1], Decimal("180.00"))

    def test_empty_without_transactions(self):
        Transaction.objects.all().delete()
        months, series = self._get()
        self.assertEqual(months, [])
        self.assertEqual(series, {"Emergency fund": [], "Vacation": []})
        self.assertEqual(
            [(row["name"], row["balances"]) for row in self._raw()["liabilities"]],
            [("Car loan", [])],
        )

    def _raw(self):
        return self.client.get(reverse("report-purposes-history")).data
