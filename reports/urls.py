from django.urls import path

from .views import (
    CashflowView,
    NetWorthView,
    PurposesView,
    SpendingDailyView,
    SpendingMonthlyView,
    SpendingView,
    WishlistReportView,
)

urlpatterns = [
    path("net-worth/", NetWorthView.as_view(), name="report-net-worth"),
    path("spending/", SpendingView.as_view(), name="report-spending"),
    path(
        "spending/monthly/",
        SpendingMonthlyView.as_view(),
        name="report-spending-monthly",
    ),
    path(
        "spending/daily/",
        SpendingDailyView.as_view(),
        name="report-spending-daily",
    ),
    path("cashflow/", CashflowView.as_view(), name="report-cashflow"),
    path("purposes/", PurposesView.as_view(), name="report-purposes"),
    path("wishlist/", WishlistReportView.as_view(), name="report-wishlist"),
]
