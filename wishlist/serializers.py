from rest_framework import serializers

from transactions.models import Category, Subcategory
from wallets.models import Purpose

from .models import Wishlist, WishlistDeposit, WishlistItem


class FundingPurposeSerializer(serializers.ModelSerializer):
    """The funding purpose plus its account ids, so a client can tell which
    accounts may pay for wishes."""

    account_ids = serializers.SerializerMethodField()

    class Meta:
        model = Purpose
        fields = ["id", "name", "account_ids"]

    def get_account_ids(self, obj) -> list[int]:
        return sorted(obj.accounts.values_list("id", flat=True))


class _CategoryRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name"]


class DepositSubcategorySerializer(serializers.ModelSerializer):
    category = _CategoryRefSerializer(read_only=True)

    class Meta:
        model = Subcategory
        fields = ["id", "name", "category"]


class WishlistReadSerializer(serializers.ModelSerializer):
    purpose = FundingPurposeSerializer(read_only=True, allow_null=True)
    deposit_subcategory = DepositSubcategorySerializer(read_only=True, allow_null=True)

    class Meta:
        model = Wishlist
        fields = ["purpose", "deposit_subcategory"]


class WishlistWriteSerializer(serializers.ModelSerializer):
    """PATCH/PUT: choose the funding purpose and the budget line (an expense
    subcategory) that plans deposits, by id (or null to unset)."""

    purpose = serializers.PrimaryKeyRelatedField(
        queryset=Purpose.objects.all(), allow_null=True, required=False
    )
    deposit_subcategory = serializers.PrimaryKeyRelatedField(
        queryset=Subcategory.objects.select_related("category"),
        allow_null=True,
        required=False,
    )

    class Meta:
        model = Wishlist
        fields = ["purpose", "deposit_subcategory"]

    def validate_deposit_subcategory(self, value):
        # Deposits into the fund are planned as spending in the budget.
        if value is not None and value.category.kind != Category.Kind.EXPENSE:
            raise serializers.ValidationError("Choose an expense subcategory.")
        return value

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


class WishlistDepositSerializer(serializers.ModelSerializer):
    """A manual monthly deposit; the month comes from the URL."""

    class Meta:
        model = WishlistDeposit
        fields = ["month", "amount"]
        read_only_fields = ["month"]

    def validate_amount(self, value):
        if value < 0:
            raise serializers.ValidationError("amount must not be negative.")
        return value
