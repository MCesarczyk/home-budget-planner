from django.utils.dateparse import parse_date
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Wishlist, WishlistDeposit, WishlistItem
from .serializers import (
    WishlistDepositSerializer,
    WishlistItemSerializer,
    WishlistReadSerializer,
    WishlistWriteSerializer,
)


def _parse_month(raw):
    """Accept YYYY-MM or a full date; return the first day of that month."""
    if not raw:
        return None
    value = parse_date(raw) or parse_date(f"{raw}-01")
    return value.replace(day=1) if value else None


@extend_schema(tags=["wishlist"])
class WishlistView(APIView):
    """Wishlist settings (a singleton): the purpose whose accounts fund it."""

    @extend_schema(responses=WishlistReadSerializer)
    def get(self, request):
        return Response(WishlistReadSerializer(Wishlist.load()).data)

    @extend_schema(request=WishlistWriteSerializer, responses=WishlistReadSerializer)
    def patch(self, request):
        serializer = WishlistWriteSerializer(
            Wishlist.load(), data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


@extend_schema(tags=["wishlist"])
class WishlistDepositView(APIView):
    """The manually planned deposit for one month (`YYYY-MM`). In the fund
    schedule it overrides the budget from that month on, until the next budget
    plan or manual entry."""

    def _month(self, raw):
        month = _parse_month(raw)
        if month is None:
            raise ValidationError({"month": ["Use YYYY-MM."]})
        return month

    @extend_schema(
        request=WishlistDepositSerializer, responses=WishlistDepositSerializer
    )
    def put(self, request, month):
        month = self._month(month)
        instance = WishlistDeposit.objects.filter(month=month).first()
        serializer = WishlistDepositSerializer(instance, data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(month=month)
        return Response(serializer.data)

    @extend_schema(responses={204: None})
    def delete(self, request, month):
        deleted, _ = WishlistDeposit.objects.filter(month=self._month(month)).delete()
        if not deleted:
            raise NotFound("No manual deposit for this month.")
        return Response(status=status.HTTP_204_NO_CONTENT)


_MONTH_PARAMS = [
    OpenApiParameter(
        "month_from",
        OpenApiTypes.STR,
        description="Inclusive lower bound on month (YYYY-MM or YYYY-MM-DD).",
    ),
    OpenApiParameter(
        "month_to",
        OpenApiTypes.STR,
        description="Inclusive upper bound on month (YYYY-MM or YYYY-MM-DD).",
    ),
]


@extend_schema_view(list=extend_schema(parameters=_MONTH_PARAMS))
@extend_schema(tags=["wishlist"])
class WishlistItemViewSet(viewsets.ModelViewSet):
    """Small dated goals funded by the wishlist's purpose."""

    serializer_class = WishlistItemSerializer

    def get_queryset(self):
        qs = WishlistItem.objects.order_by("month", "name")
        params = self.request.query_params
        if month_from := _parse_month(params.get("month_from")):
            qs = qs.filter(month__gte=month_from)
        if month_to := _parse_month(params.get("month_to")):
            qs = qs.filter(month__lte=month_to)
        return qs
