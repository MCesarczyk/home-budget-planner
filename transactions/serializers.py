from django.db import transaction as db_transaction
from rest_framework import serializers

from wallets.serializers import AccountRefSerializer
from wishlist.models import WishlistItem
from wishlist.services import apply_wish_done, validate_wish_payment

from .models import Category, Subcategory, Transaction


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "kind"]


class SubcategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Subcategory
        fields = ["id", "category", "name"]


class SubcategoryNestedSerializer(serializers.ModelSerializer):
    """Subcategory with its category expanded — for embedding in transactions."""

    category = CategorySerializer(read_only=True)

    class Meta:
        model = Subcategory
        fields = ["id", "name", "category"]


class WishRefSerializer(serializers.ModelSerializer):
    """Lightweight wish reference for embedding in a transaction."""

    class Meta:
        model = WishlistItem
        fields = ["id", "name"]


class TransactionReadSerializer(serializers.ModelSerializer):
    """GET representation: related data expanded so a client can render a
    transaction without extra lookups. All relations are already pulled by the
    viewset's `select_related`, so nesting adds no queries."""

    # Derived from which account legs are set — never stored (see model docstring).
    type = serializers.SerializerMethodField()
    source_account = AccountRefSerializer(read_only=True)
    destination_account = AccountRefSerializer(read_only=True)
    subcategory = SubcategoryNestedSerializer(read_only=True)
    wishlist_item = WishRefSerializer(read_only=True, allow_null=True)

    class Meta:
        model = Transaction
        fields = [
            "id",
            "type",
            "tx_date",
            "amount",
            "comment",
            "source_account",
            "destination_account",
            "subcategory",
            "affects_cashflow",
            "wishlist_item",
        ]

    def get_type(self, obj) -> str:
        if obj.source_account_id and obj.destination_account_id:
            return "transfer"
        return "income" if obj.destination_account_id else "expense"


class TransactionWriteSerializer(serializers.ModelSerializer):
    """POST/PUT/PATCH representation: related data is set by id. Carries the
    cross-table validation; responses echo the nested read shape.

    `wishlist_item` links the spending to a wish (partial payments allowed);
    `wish_done` is the user's decision taken with the payment — mark the wish
    done (true), reopen it (false), or leave it as is (omitted)."""

    wish_done = serializers.BooleanField(write_only=True, required=False)

    class Meta:
        model = Transaction
        fields = [
            "id",
            "tx_date",
            "amount",
            "comment",
            "source_account",
            "destination_account",
            "subcategory",
            "affects_cashflow",
            "wishlist_item",
            "wish_done",
        ]

    @db_transaction.atomic
    def create(self, validated_data):
        done = validated_data.pop("wish_done", None)
        instance = super().create(validated_data)
        apply_wish_done(instance.wishlist_item, done)
        return instance

    @db_transaction.atomic
    def update(self, instance, validated_data):
        done = validated_data.pop("wish_done", None)
        instance = super().update(instance, validated_data)
        apply_wish_done(instance.wishlist_item, done)
        return instance

    def to_representation(self, instance):
        # Return the expanded shape after a write, matching GET.
        return TransactionReadSerializer(instance, context=self.context).data

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("amount must be positive.")
        return value

    def validate(self, attrs):
        """Enforce the shape rules that DB CHECK constraints and the cross-table
        category-compatibility rule (docs/schema_design.md) express, surfacing
        them as 400s rather than IntegrityErrors."""

        def resolved(field):
            # On partial updates, fall back to the current instance value.
            if field in attrs:
                return attrs[field]
            return getattr(self.instance, field, None)

        source = resolved("source_account")
        destination = resolved("destination_account")
        subcategory = resolved("subcategory")
        affects_cashflow = resolved("affects_cashflow")
        if affects_cashflow is None:  # create without the field: model default
            affects_cashflow = True
        wish = resolved("wishlist_item")

        if "wish_done" in attrs and wish is None:
            raise serializers.ValidationError(
                {"wish_done": "wish_done requires a wishlist_item."}
            )
        # Re-check whenever the link or either leg is (re)written, so a partial
        # update can't move a wish payment onto a non-funding account.
        if wish is not None and (
            self.instance is None
            or {"wishlist_item", "source_account", "destination_account"} & attrs.keys()
        ):
            validate_wish_payment(source, destination)

        if source is None and destination is None:
            raise serializers.ValidationError(
                "A transaction must set source_account, destination_account, or both."
            )
        if source is not None and source == destination:
            raise serializers.ValidationError(
                "source_account and destination_account must differ (no self-transfer)."
            )

        is_transfer = source is not None and destination is not None
        if is_transfer:
            return attrs

        # Income (destination only) or expense (source only): subcategory required
        # and its category kind must match the transaction shape.
        if subcategory is None and not affects_cashflow:
            # Net-worth-only revaluation: no category needed.
            return attrs
        if subcategory is None:
            raise serializers.ValidationError(
                "An income or expense transaction requires a subcategory."
            )
        shape = "income" if destination is not None else "expense"
        expected_kind = (
            Category.Kind.INCOME if shape == "income" else Category.Kind.EXPENSE
        )
        if subcategory.category.kind != expected_kind:
            raise serializers.ValidationError(
                f"An {shape} transaction requires a subcategory whose category kind "
                f"is '{expected_kind}', but '{subcategory.name}' belongs to a "
                f"'{subcategory.category.kind}' category."
            )
        return attrs
