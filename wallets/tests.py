from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from wallets.models import Account


class ArchiveRuleTests(APITestCase):
    """AccountSerializer zero-balance archive invariant: an account can only be
    archived (is_active True -> False) once its computed balance is zero."""

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")

    def setUp(self):
        self.client.force_authenticate(self.user)

    def _patch(self, account, **body):
        return self.client.patch(
            reverse("account-detail", args=[account.id]), body, format="json"
        )

    def test_cannot_archive_account_with_balance(self):
        acc = Account.objects.create(
            name="Funded", type="savings", opening_balance=Decimal("100")
        )
        resp = self._patch(acc, is_active=False)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        acc.refresh_from_db()
        self.assertTrue(acc.is_active)

    def test_can_archive_empty_account(self):
        acc = Account.objects.create(
            name="Empty", type="savings", opening_balance=Decimal("0")
        )
        resp = self._patch(acc, is_active=False)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        acc.refresh_from_db()
        self.assertFalse(acc.is_active)

    def test_can_reactivate_account(self):
        acc = Account.objects.create(
            name="Archived",
            type="savings",
            opening_balance=Decimal("0"),
            is_active=False,
        )
        resp = self._patch(acc, is_active=True)
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        acc.refresh_from_db()
        self.assertTrue(acc.is_active)

    def test_editing_already_archived_account_not_blocked(self):
        # The rule fires only on the active -> inactive transition. Editing an
        # already-archived account (even one still showing a balance, as the
        # seeded data may) must not be blocked.
        acc = Account.objects.create(
            name="Old",
            type="savings",
            opening_balance=Decimal("500"),
            is_active=False,
        )
        resp = self._patch(acc, name="Old Renamed")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        acc.refresh_from_db()
        self.assertEqual(acc.name, "Old Renamed")

    def test_create_inactive_account_with_balance_rejected(self):
        resp = self.client.post(
            reverse("account-list"),
            {
                "name": "New",
                "type": "savings",
                "opening_balance": "100.00",
                "is_active": False,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_create_inactive_account_zero_balance_ok(self):
        resp = self.client.post(
            reverse("account-list"),
            {
                "name": "New",
                "type": "savings",
                "opening_balance": "0.00",
                "is_active": False,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)


class NetWorthReportTests(APITestCase):
    """The net-worth report omits inactive accounts from both the account lists
    and the totals."""

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        cls.active = Account.objects.create(
            name="Active", type="savings", opening_balance=Decimal("1000")
        )
        cls.inactive = Account.objects.create(
            name="Inactive",
            type="savings",
            opening_balance=Decimal("500"),
            is_active=False,
        )

    def setUp(self):
        self.client.force_authenticate(self.user)

    def test_networth_excludes_inactive_accounts(self):
        resp = self.client.get(reverse("report-net-worth"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        names = [a["name"] for a in resp.data["assets"] + resp.data["liabilities"]]
        self.assertIn("Active", names)
        self.assertNotIn("Inactive", names)
        # Totals reflect only the active account's balance, not the archived 500.
        self.assertEqual(Decimal(str(resp.data["total_assets"])), Decimal("1000"))
        self.assertEqual(Decimal(str(resp.data["net_worth"])), Decimal("1000"))


class BalanceAdjustmentAPITests(APITestCase):
    """POST /accounts/{id}/adjust-balance/ books the difference between the
    entered value and the computed balance as an income or expense."""

    @classmethod
    def setUpTestData(cls):
        from transactions.models import Category, Subcategory

        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        income_cat = Category.objects.create(
            name="Investments", kind=Category.Kind.INCOME
        )
        cls.gain_sub = Subcategory.objects.create(category=income_cat, name="Gains")
        expense_cat = Category.objects.create(
            name="Investment costs", kind=Category.Kind.EXPENSE
        )
        cls.loss_sub = Subcategory.objects.create(category=expense_cat, name="Losses")

    def setUp(self):
        self.client.force_authenticate(self.user)
        self.account = Account.objects.create(
            name="Deposit", type="savings", opening_balance=Decimal("10000")
        )

    def _adjust(self, account, **body):
        return self.client.post(
            reverse("account-adjust-balance", args=[account.id]), body, format="json"
        )

    def test_gain_creates_income(self):
        resp = self._adjust(
            self.account, target_balance="10250.00", subcategory=self.gain_sub.id
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        tx = resp.data["transaction"]
        self.assertEqual(tx["type"], "income")
        self.assertEqual(Decimal(tx["amount"]), Decimal("250"))
        self.assertEqual(tx["comment"], "Balance adjustment")
        self.assertEqual(resp.data["previous_balance"], "10000.00")
        self.assertEqual(resp.data["new_balance"], "10250.00")
        self.assertEqual(self.account.balance, Decimal("10250"))

    def test_loss_creates_expense(self):
        resp = self._adjust(
            self.account,
            target_balance="9880.00",
            subcategory=self.loss_sub.id,
            tx_date="2026-11-01",
            comment="Fund drop",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        tx = resp.data["transaction"]
        self.assertEqual(tx["type"], "expense")
        self.assertEqual(Decimal(tx["amount"]), Decimal("120"))
        self.assertEqual(tx["tx_date"], "2026-11-01")
        self.assertEqual(tx["comment"], "Fund drop")
        self.assertEqual(self.account.balance, Decimal("9880"))

    def test_liability_paid_down_is_income(self):
        loan = Account.objects.create(
            name="Loan", type="liability", opening_balance=Decimal("-5000")
        )
        resp = self._adjust(loan, target_balance="-4800", subcategory=self.gain_sub.id)
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assertEqual(resp.data["transaction"]["type"], "income")
        self.assertEqual(loan.balance, Decimal("-4800"))

    def test_zero_difference_rejected(self):
        resp = self._adjust(
            self.account, target_balance="10000", subcategory=self.gain_sub.id
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_wrong_subcategory_kind_rejected(self):
        resp = self._adjust(
            self.account, target_balance="10500", subcategory=self.loss_sub.id
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.account.balance, Decimal("10000"))

    def test_archived_account_rejected(self):
        archived = Account.objects.create(
            name="Old", type="savings", opening_balance=Decimal("0"), is_active=False
        )
        resp = self._adjust(archived, target_balance="10", subcategory=self.gain_sub.id)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_net_worth_reflects_adjustment(self):
        self._adjust(self.account, target_balance="10250", subcategory=self.gain_sub.id)
        nw = self.client.get(reverse("report-net-worth")).data
        self.assertEqual(Decimal(str(nw["net_worth"])), Decimal("10250"))

    def test_net_worth_only_revaluation_skips_cashflow_and_spending(self):
        # A debt grows because its rate changed: no money moved.
        loan = Account.objects.create(
            name="Mortgage", type="liability", opening_balance=Decimal("-5000")
        )
        resp = self._adjust(
            loan, target_balance="-5300", affects_cashflow=False, tx_date="2026-11-10"
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        tx = resp.data["transaction"]
        self.assertEqual(tx["type"], "expense")
        self.assertFalse(tx["affects_cashflow"])
        self.assertIsNone(tx["subcategory"])
        self.assertEqual(loan.balance, Decimal("-5300"))

        nw = self.client.get(reverse("report-net-worth")).data
        # Deposit 10000 + mortgage -5300.
        self.assertEqual(Decimal(str(nw["net_worth"])), Decimal("4700"))
        cashflow = self.client.get(reverse("report-cashflow")).data
        self.assertEqual(Decimal(str(cashflow["totals"]["expense"])), Decimal("0"))
        spending = self.client.get(reverse("report-spending")).data
        self.assertEqual(Decimal(str(spending["total"])), Decimal("0"))

    def test_net_worth_only_gain_excluded_from_cashflow_even_with_subcategory(self):
        pension = Account.objects.create(
            name="Pension", type="investment", opening_balance=Decimal("1000")
        )
        resp = self._adjust(
            pension,
            target_balance="1100",
            subcategory=self.gain_sub.id,
            affects_cashflow=False,
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        cashflow = self.client.get(reverse("report-cashflow")).data
        self.assertEqual(Decimal(str(cashflow["totals"]["income"])), Decimal("0"))

    def test_cashflow_adjustment_still_requires_subcategory(self):
        resp = self._adjust(self.account, target_balance="10250")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
