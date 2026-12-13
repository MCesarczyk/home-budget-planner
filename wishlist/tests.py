from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from transactions.models import Category, Subcategory, Transaction
from wallets.models import Account, Purpose

from .models import Wishlist, WishlistDeposit, WishlistItem


class WishlistSettingsTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        cls.fund = Purpose.objects.create(name="Irregular expenses")

    def setUp(self):
        self.client.force_authenticate(self.user)

    def test_get_without_purpose(self):
        resp = self.client.get(reverse("wishlist"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data, {"purpose": None, "deposit_subcategory": None})

    def test_patch_sets_and_clears_purpose(self):
        resp = self.client.patch(
            reverse("wishlist"), {"purpose": self.fund.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["purpose"],
            {"id": self.fund.id, "name": "Irregular expenses", "account_ids": []},
        )
        self.assertEqual(Wishlist.load().purpose, self.fund)

        resp = self.client.patch(reverse("wishlist"), {"purpose": None}, format="json")
        self.assertEqual(resp.data["purpose"], None)
        self.assertEqual(Wishlist.objects.count(), 1)

    def test_unknown_purpose_rejected(self):
        resp = self.client.patch(reverse("wishlist"), {"purpose": 9999}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_funding_purpose_cannot_be_deleted(self):
        wl = Wishlist.load()
        wl.purpose = self.fund
        wl.save()
        resp = self.client.delete(reverse("purpose-detail", args=[self.fund.id]))
        self.assertEqual(resp.status_code, status.HTTP_409_CONFLICT)

    def test_patch_sets_and_clears_deposit_subcategory(self):
        savings = Category.objects.create(name="Savings", kind=Category.Kind.EXPENSE)
        line = Subcategory.objects.create(category=savings, name="Wishlist")
        resp = self.client.patch(
            reverse("wishlist"), {"deposit_subcategory": line.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["deposit_subcategory"],
            {
                "id": line.id,
                "name": "Wishlist",
                "category": {"id": savings.id, "name": "Savings"},
            },
        )
        # Setting the line leaves the purpose alone.
        self.assertIsNone(resp.data["purpose"])

        resp = self.client.patch(
            reverse("wishlist"), {"deposit_subcategory": None}, format="json"
        )
        self.assertIsNone(resp.data["deposit_subcategory"])

    def test_income_deposit_subcategory_rejected(self):
        salary = Category.objects.create(name="Salary", kind=Category.Kind.INCOME)
        line = Subcategory.objects.create(category=salary, name="Job")
        resp = self.client.patch(
            reverse("wishlist"), {"deposit_subcategory": line.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("deposit_subcategory", resp.data)


class WishlistDepositTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")

    def setUp(self):
        self.client.force_authenticate(self.user)

    def _url(self, month):
        return reverse("wishlist-deposit", args=[month])

    def test_put_creates_then_updates(self):
        resp = self.client.put(
            self._url("2027-03"), {"amount": "250.00"}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data, {"month": "2027-03-01", "amount": "250.00"})

        resp = self.client.put(self._url("2027-03"), {"amount": "0"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(WishlistDeposit.objects.count(), 1)
        self.assertEqual(WishlistDeposit.objects.get().amount, 0)

    def test_negative_amount_rejected(self):
        resp = self.client.put(self._url("2027-03"), {"amount": "-1"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_bad_month_rejected(self):
        resp = self.client.put(self._url("march"), {"amount": "10"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_delete(self):
        WishlistDeposit.objects.create(month="2027-03-01", amount="10")
        resp = self.client.delete(self._url("2027-03"))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(WishlistDeposit.objects.exists())
        resp = self.client.delete(self._url("2027-03"))
        self.assertEqual(resp.status_code, status.HTTP_404_NOT_FOUND)


class WishlistItemTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")

    def setUp(self):
        self.client.force_authenticate(self.user)

    def _create(self, **overrides):
        payload = {
            "name": "Espresso machine",
            "month": "2027-02-14",
            "amount": "1700.00",
        }
        payload.update(overrides)
        return self.client.post(reverse("wishlist-item-list"), payload, format="json")

    def test_create_normalises_month_and_defaults(self):
        resp = self._create(kind="want")
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp.data["month"], "2027-02-01")
        self.assertEqual(resp.data["kind"], "want")
        self.assertFalse(resp.data["is_bought"])
        self.assertEqual(resp.data["note"], "")

    def test_non_positive_amount_rejected(self):
        for amount in ("0", "-5"):
            resp = self._create(amount=amount)
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_kind_rejected(self):
        resp = self._create(kind="luxury")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_patch_marks_bought(self):
        item_id = self._create().data["id"]
        resp = self.client.patch(
            reverse("wishlist-item-detail", args=[item_id]),
            {"is_bought": True},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(WishlistItem.objects.get(pk=item_id).is_bought)

    def test_delete(self):
        item_id = self._create().data["id"]
        resp = self.client.delete(reverse("wishlist-item-detail", args=[item_id]))
        self.assertEqual(resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(WishlistItem.objects.exists())

    def test_month_filters(self):
        for month in ("2026-12-01", "2027-03-01", "2027-06-01"):
            WishlistItem.objects.create(name=month, month=month, amount=10)
        resp = self.client.get(
            reverse("wishlist-item-list"),
            {"month_from": "2027-01", "month_to": "2027-03"},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual([r["name"] for r in resp.data["results"]], ["2027-03-01"])


class WishPaymentTests(APITestCase):
    """Linking spending to a wish: only from the funding purpose's accounts,
    partial payments allowed, and the done decision taken with each payment."""

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="t", password="pw")
        cls.fund = Purpose.objects.create(name="Irregular")
        cls.fund_a = Account.objects.create(
            name="Fund A", type="savings", purpose=cls.fund, opening_balance="5000"
        )
        cls.fund_b = Account.objects.create(
            name="Fund B", type="savings", purpose=cls.fund
        )
        cls.checking = Account.objects.create(
            name="Checking", type="checking", opening_balance="5000"
        )
        cls.card = Account.objects.create(name="Card", type="liability")
        gear = Category.objects.create(name="Gear", kind=Category.Kind.EXPENSE)
        cls.sub = Subcategory.objects.create(category=gear, name="Gadgets")

    def setUp(self):
        self.client.force_authenticate(self.user)
        wl = Wishlist.load()
        wl.purpose = self.fund
        wl.save()
        self.wish = WishlistItem.objects.create(
            name="Espresso", month="2026-12-01", amount="1200"
        )

    def _pay(self, **overrides):
        payload = {
            "tx_date": "2026-11-20",
            "amount": "500.00",
            "source_account": self.fund_a.id,
            "subcategory": self.sub.id,
            "wishlist_item": self.wish.id,
        }
        payload.update(overrides)
        return self.client.post(reverse("transaction-list"), payload, format="json")

    def test_payment_from_funding_account_links_wish(self):
        resp = self._pay()
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)
        self.assertEqual(
            resp.data["wishlist_item"], {"id": self.wish.id, "name": "Espresso"}
        )
        self.wish.refresh_from_db()
        self.assertFalse(self.wish.is_bought)  # wish_done omitted -> unchanged

    def test_payment_from_other_account_rejected(self):
        resp = self._pay(source_account=self.checking.id)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("wishlist_item", resp.data)

    def test_payment_without_funding_purpose_rejected(self):
        wl = Wishlist.load()
        wl.purpose = None
        wl.save()
        resp = self._pay()
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("funding purpose", str(resp.data["wishlist_item"]))

    def test_internal_fund_transfer_rejected(self):
        resp = self._pay(destination_account=self.fund_b.id, subcategory=None)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_transfer_out_of_fund_allowed(self):
        resp = self._pay(destination_account=self.card.id, subcategory=None)
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.data)

    def test_wish_done_marks_and_reopens(self):
        self._pay(wish_done=True)
        self.wish.refresh_from_db()
        self.assertTrue(self.wish.is_bought)
        self._pay(amount="50.00", wish_done=False)
        self.wish.refresh_from_db()
        self.assertFalse(self.wish.is_bought)

    def test_wish_done_requires_wish(self):
        resp = self._pay(wishlist_item=None, wish_done=True)
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("wish_done", resp.data)

    def test_rejected_payment_does_not_mark_done(self):
        self._pay(source_account=self.checking.id, wish_done=True)
        self.wish.refresh_from_db()
        self.assertFalse(self.wish.is_bought)

    def test_patch_moving_payment_to_foreign_account_rejected(self):
        tx_id = self._pay().data["id"]
        resp = self.client.patch(
            reverse("transaction-detail", args=[tx_id]),
            {"source_account": self.checking.id},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unrelated_patch_keeps_old_payment_valid(self):
        # Changing the funding purpose later doesn't invalidate past payments.
        tx_id = self._pay().data["id"]
        wl = Wishlist.load()
        wl.purpose = None
        wl.save()
        resp = self.client.patch(
            reverse("transaction-detail", args=[tx_id]),
            {"comment": "receipt in drawer"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK, resp.data)

    def test_filter_payments_by_wish(self):
        self._pay()
        self._pay(amount="100.00")
        Transaction.objects.create(
            source_account=self.checking,
            subcategory=self.sub,
            tx_date="2026-11-21",
            amount="9.99",
        )
        resp = self.client.get(
            reverse("transaction-list"), {"wishlist_item": self.wish.id}
        )
        self.assertEqual(resp.data["count"], 2)

    def test_deleting_wish_unlinks_payments(self):
        tx_id = self._pay().data["id"]
        self.client.delete(reverse("wishlist-item-detail", args=[self.wish.id]))
        self.assertIsNone(Transaction.objects.get(pk=tx_id).wishlist_item_id)
