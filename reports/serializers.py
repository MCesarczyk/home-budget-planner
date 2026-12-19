from rest_framework import serializers

# Report responses are computed dicts, not model instances. These serializers
# exist to format decimals as strings (consistent with the rest of the API) and
# to give drf-spectacular an accurate schema for the docs.

_MONEY = dict(max_digits=16, decimal_places=2)


# --- Net worth ---------------------------------------------------------------
class AccountBalanceSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    type = serializers.CharField()
    balance = serializers.DecimalField(**_MONEY)


class NetWorthSerializer(serializers.Serializer):
    assets = AccountBalanceSerializer(many=True)
    total_assets = serializers.DecimalField(**_MONEY)
    # Liability balances are negative; total_liabilities is their signed sum, so
    # net_worth = total_assets + total_liabilities.
    liabilities = AccountBalanceSerializer(many=True)
    total_liabilities = serializers.DecimalField(**_MONEY)
    net_worth = serializers.DecimalField(**_MONEY)


# --- Spending by category ----------------------------------------------------
class SpendingSubcategorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    total = serializers.DecimalField(**_MONEY)


class SpendingCategorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    kind = serializers.CharField()
    total = serializers.DecimalField(**_MONEY)
    subcategories = SpendingSubcategorySerializer(many=True)


class SpendingReportSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField(allow_null=True)
    total = serializers.DecimalField(**_MONEY)
    categories = SpendingCategorySerializer(many=True)


# --- Spending per month by category ------------------------------------------
class SpendingMonthlyCategorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    total = serializers.DecimalField(**_MONEY)


class SpendingPeriodSubcategorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    total = serializers.DecimalField(**_MONEY)


class SpendingMonthCategorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    total = serializers.DecimalField(**_MONEY)
    subcategories = SpendingPeriodSubcategorySerializer(many=True)


class SpendingMonthSerializer(serializers.Serializer):
    month = serializers.CharField()  # "YYYY-MM"
    total = serializers.DecimalField(**_MONEY)
    categories = SpendingMonthCategorySerializer(many=True)


class SpendingMonthlyReportSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField(allow_null=True)
    # Every category in the range, largest total first.
    categories = SpendingMonthlyCategorySerializer(many=True)
    months = SpendingMonthSerializer(many=True)


# --- Spending per day by category --------------------------------------------
class SpendingDaySerializer(serializers.Serializer):
    date = serializers.CharField()  # "YYYY-MM-DD"
    total = serializers.DecimalField(**_MONEY)
    categories = SpendingMonthCategorySerializer(many=True)


class SpendingDailyReportSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField(allow_null=True)
    # Every category in the range, largest total first.
    categories = SpendingMonthlyCategorySerializer(many=True)
    days = SpendingDaySerializer(many=True)


# --- Cashflow (income vs expense over time) ----------------------------------
class CashflowMonthSerializer(serializers.Serializer):
    month = serializers.CharField()  # "YYYY-MM"
    income = serializers.DecimalField(**_MONEY)
    expense = serializers.DecimalField(**_MONEY)
    net = serializers.DecimalField(**_MONEY)


class CashflowTotalsSerializer(serializers.Serializer):
    income = serializers.DecimalField(**_MONEY)
    expense = serializers.DecimalField(**_MONEY)
    net = serializers.DecimalField(**_MONEY)


class CashflowReportSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField(allow_null=True)
    months = CashflowMonthSerializer(many=True)
    totals = CashflowTotalsSerializer()


# --- Purpose progress --------------------------------------------------------
class PurposeAccountSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    balance = serializers.DecimalField(**_MONEY)


class PurposeProgressSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    target_amount = serializers.DecimalField(allow_null=True, **_MONEY)
    current_amount = serializers.DecimalField(**_MONEY)
    # current / target, or null when the purpose has no target.
    progress = serializers.FloatField(allow_null=True)
    accounts = PurposeAccountSerializer(many=True)


class PurposesReportSerializer(serializers.Serializer):
    purposes = PurposeProgressSerializer(many=True)


class PurposeHistorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    target_amount = serializers.DecimalField(allow_null=True, **_MONEY)
    balances = serializers.ListField(child=serializers.DecimalField(**_MONEY))


class PurposesHistoryReportSerializer(serializers.Serializer):
    date_from = serializers.DateField(allow_null=True)
    date_to = serializers.DateField(allow_null=True)
    months = serializers.ListField(child=serializers.CharField())  # "YYYY-MM"
    purposes = PurposeHistorySerializer(many=True)


# --- Wishlist fund schedule --------------------------------------------------
class WishlistPurposeSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    current_amount = serializers.DecimalField(**_MONEY)
    # Accounts that may pay for wishes.
    account_ids = serializers.ListField(child=serializers.IntegerField())


class WishlistAmountsSerializer(serializers.Serializer):
    need = serializers.DecimalField(**_MONEY)
    want = serializers.DecimalField(**_MONEY)
    total = serializers.DecimalField(**_MONEY)


class WishlistMonthSerializer(serializers.Serializer):
    month = serializers.DateField()
    opening = serializers.DecimalField(**_MONEY)
    deposit = serializers.DecimalField(**_MONEY)
    # Real money taken out of the fund (current month only; 0 when planned).
    withdrawn = serializers.DecimalField(**_MONEY)
    # Unbought items due this month, by kind.
    need = serializers.DecimalField(**_MONEY)
    want = serializers.DecimalField(**_MONEY)
    outflow = serializers.DecimalField(**_MONEY)
    closing = serializers.DecimalField(**_MONEY)
    # True for the current month (actuals), false for planned months.
    is_actual = serializers.BooleanField()
    # Where the deposit comes from: "actual" (current month), "budget" (the
    # plan in effect), "manual" (entered for the month) or "none" (0).
    deposit_source = serializers.ChoiceField(
        choices=["actual", "budget", "manual", "none"]
    )
    # When the deposit was set: the budget plan's month or the manual entry's
    # month. Differs from `month` when the amount is inherited; null for
    # "actual" and "none".
    deposit_from_month = serializers.DateField(allow_null=True)
    planned_deposit = serializers.DecimalField(**_MONEY, allow_null=True)


class WishlistReportItemSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    month = serializers.DateField()
    amount = serializers.DecimalField(**_MONEY)
    kind = serializers.CharField()
    note = serializers.CharField(allow_blank=True)
    is_bought = serializers.BooleanField()
    # Unbought and dated before the current month — rolled into it.
    is_overdue = serializers.BooleanField()
    # Σ linked payments; remaining = what is left of the estimate (0 once done).
    paid = serializers.DecimalField(**_MONEY)
    remaining = serializers.DecimalField(**_MONEY)
    payment_count = serializers.IntegerField()


class WishlistReportSerializer(serializers.Serializer):
    purpose = WishlistPurposeSerializer(allow_null=True)
    totals = WishlistAmountsSerializer()
    monthly_average = WishlistAmountsSerializer()
    months = WishlistMonthSerializer(many=True)
    items = WishlistReportItemSerializer(many=True)
    overdue_count = serializers.IntegerField()
