from django.db import transaction as db_transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from transactions.serializers import (
    TransactionReadSerializer,
    TransactionWriteSerializer,
)

from .models import Account, Purpose
from .serializers import (
    AccountSerializer,
    BalanceAdjustmentSerializer,
    PurposeSerializer,
)


class PurposeViewSet(viewsets.ModelViewSet):
    queryset = Purpose.objects.all().order_by("name")
    serializer_class = PurposeSerializer


class AccountViewSet(
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    """Accounts support list/retrieve/create/update but **not** delete: they are
    soft-archived by setting ``is_active=False`` (see docs/schema_design.md)."""

    queryset = Account.objects.select_related("purpose").order_by("name")
    serializer_class = AccountSerializer

    @extend_schema(
        request=BalanceAdjustmentSerializer,
        responses={
            201: inline_serializer(
                name="BalanceAdjustmentResult",
                fields={
                    "transaction": TransactionReadSerializer(),
                    "previous_balance": serializers.DecimalField(
                        max_digits=14, decimal_places=2
                    ),
                    "new_balance": serializers.DecimalField(
                        max_digits=14, decimal_places=2
                    ),
                },
            )
        },
    )
    @action(detail=True, methods=["post"], url_path="adjust-balance")
    def adjust_balance(self, request, pk=None):
        """Set the account to its actual current value: the difference against
        the computed balance becomes an income (gain) or expense (loss). The
        difference is always taken against today's balance, whatever tx_date.

        With affects_cashflow=false it is a net-worth-only revaluation: the
        balance moves but cashflow, spending and budgets ignore it, and no
        subcategory is needed."""
        params = BalanceAdjustmentSerializer(data=request.data)
        params.is_valid(raise_exception=True)
        data = params.validated_data

        with db_transaction.atomic():
            # Lock the row so two concurrent adjustments can't both book the
            # same difference.
            account = get_object_or_404(Account.objects.select_for_update(), pk=pk)
            if not account.is_active:
                raise serializers.ValidationError(
                    "Cannot adjust the balance of an archived account."
                )
            previous = account.balance
            diff = data["target_balance"] - previous
            if diff == 0:
                raise serializers.ValidationError(
                    {"target_balance": "Balance already matches; nothing to adjust."}
                )

            tx_data = {
                "tx_date": data.get("tx_date") or timezone.localdate(),
                "amount": abs(diff),
                "comment": data["comment"],
                "subcategory": data.get("subcategory"),
                "affects_cashflow": data["affects_cashflow"],
            }
            if diff > 0:
                tx_data["destination_account"] = account.id
            else:
                tx_data["source_account"] = account.id

            # Reuse the transaction write rules (subcategory kind must match
            # income/expense shape).
            tx_serializer = TransactionWriteSerializer(
                data=tx_data, context=self.get_serializer_context()
            )
            tx_serializer.is_valid(raise_exception=True)
            tx_serializer.save()

        return Response(
            {
                "transaction": tx_serializer.data,
                "previous_balance": f"{previous:.2f}",
                "new_balance": f"{account.balance:.2f}",
            },
            status=status.HTTP_201_CREATED,
        )
