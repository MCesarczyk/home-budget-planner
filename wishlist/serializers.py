from rest_framework import serializers

from wallets.models import Purpose

from .models import Wishlist, WishlistItem


class FundingPurposeSerializer(serializers.ModelSerializer):
    """The funding purpose plus its account ids, so a client can tell which
    accounts may pay for wishes."""

    account_ids = serializers.SerializerMethodField()

    class Meta:
        model = Purpose
        fields = ["id", "name", "account_ids"]

    def get_account_ids(self, obj) -> list[int]:
        return sorted(obj.accounts.values_list("id", flat=True))


class WishlistReadSerializer(serializers.ModelSerializer):
    purpose = FundingPurposeSerializer(read_only=True, allow_null=True)

    class Meta:
        model = Wishlist
        fields = ["purpose"]


class WishlistWriteSerializer(serializers.ModelSerializer):
    """PATCH/PUT: choose the funding purpose by id (or null to unset)."""

    purpose = serializers.PrimaryKeyRelatedField(
        queryset=Purpose.objects.all(), allow_null=True
    )

    class Meta:
        model = Wishlist
        fields = ["purpose"]

    def to_representation(self, instance):
        return WishlistReadSerializer(instance, context=self.context).data


class WishlistItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = WishlistItem
        fields = ["id", "name", "month", "amount", "kind", "note", "is_bought"]

    def validate_month(self, value):
        # Month-grained like budget plans: any day means that month.
        return value.replace(day=1)

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("amount must be positive.")
        return value
