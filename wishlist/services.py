"""Wishlist domain rules used by other apps (the transactions serializer).

Kept here so the transactions app only calls into the wishlist instead of
encoding wishlist policy itself."""

from rest_framework import serializers

from wallets.models import Account

from .models import Wishlist


def funding_account_ids():
    """Ids of the accounts belonging to the wishlist's funding purpose (empty
    when no purpose is chosen)."""
    purpose_id = Wishlist.load().purpose_id
    if purpose_id is None:
        return set()
    return set(
        Account.objects.filter(purpose_id=purpose_id).values_list("id", flat=True)
    )


def validate_wish_payment(source, destination):
    """A wish may only be paid from an account of the funding purpose, and the
    money must leave the purpose (a move between its own accounts isn't spend).
    Raises a field-keyed ValidationError so the API answers 400."""
    wishlist = Wishlist.load()
    if wishlist.purpose_id is None:
        raise serializers.ValidationError(
            {"wishlist_item": "Choose a funding purpose before paying for wishes."}
        )
    fund_ids = funding_account_ids()
    if source is None or source.id not in fund_ids:
        raise serializers.ValidationError(
            {
                "wishlist_item": "Wish payments must come from an account of "
                f"'{wishlist.purpose.name}'."
            }
        )
    if destination is not None and destination.id in fund_ids:
        raise serializers.ValidationError(
            {
                "wishlist_item": "A transfer between the funding purpose's own "
                "accounts cannot pay for a wish."
            }
        )


def apply_wish_done(item, done):
    """Record the user's decision taken with a payment: done (True), reopened
    (False) or left as is (None)."""
    if item is None or done is None or item.is_bought == done:
        return
    item.is_bought = done
    item.save(update_fields=["is_bought"])
