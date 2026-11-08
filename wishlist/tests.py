from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from wallets.models import Purpose

from .models import Wishlist, WishlistItem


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
        self.assertEqual(resp.data, {"purpose": None})

    def test_patch_sets_and_clears_purpose(self):
        resp = self.client.patch(
            reverse("wishlist"), {"purpose": self.fund.id}, format="json"
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(
            resp.data["purpose"], {"id": self.fund.id, "name": "Irregular expenses"}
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
