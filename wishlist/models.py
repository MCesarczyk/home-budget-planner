from django.db import models
from django.db.models import Q


class Wishlist(models.Model):
    """Singleton settings row for the wishlist: which purpose funds it.

    The link lives here, not on Purpose, so the wallets taxonomy stays unaware of
    the wishlist. PROTECT keeps the funding purpose from being deleted while it is
    in use (surfaced as 409 by the API exception handler)."""

    SINGLETON_PK = 1

    purpose = models.ForeignKey(
        "wallets.Purpose",
        on_delete=models.PROTECT,
        related_name="+",
        null=True,
        blank=True,
    )
    # The budget line (an expense subcategory) whose planned amount is the
    # month's deposit into the fund. SET_NULL: deleting the subcategory just
    # unplans the deposits rather than blocking the delete.
    deposit_subcategory = models.ForeignKey(
        "transactions.Subcategory",
        on_delete=models.SET_NULL,
        related_name="+",
        null=True,
        blank=True,
    )

    def __str__(self):
        return f"Wishlist (funded by {self.purpose or '—'})"

    def save(self, *args, **kwargs):
        self.pk = self.SINGLETON_PK
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        obj, _ = cls.objects.select_related("purpose").get_or_create(
            pk=cls.SINGLETON_PK
        )
        return obj


class WishlistItem(models.Model):
    """A small, dated goal (a gadget, a vet visit, a course) paid out of the
    wishlist's funding purpose. Month-grained like BudgetPlan — stored as the
    first day of the month. `amount` is a positive magnitude."""

    class Kind(models.TextChoices):
        NEED = "need"
        WANT = "want"

    name = models.CharField(max_length=100)
    month = models.DateField()
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    kind = models.CharField(max_length=4, choices=Kind.choices, default=Kind.NEED)
    note = models.CharField(max_length=255, blank=True)
    is_bought = models.BooleanField(default=False, db_default=False)

    class Meta:
        ordering = ["month", "name"]
        constraints = [
            models.CheckConstraint(
                name="wishlist_item_amount_positive",
                condition=Q(amount__gt=0),
            ),
        ]

    def __str__(self):
        return f"{str(self.month)[:7]} {self.name} {self.amount}"


class WishlistDeposit(models.Model):
    """A manually planned deposit into the wishlist fund, set at one month and
    carried forward until the next budget plan or manual entry. Month-grained (first day). Zero is
    allowed: "nothing this month" differs from "not planned"."""

    month = models.DateField(unique=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["month"]
        constraints = [
            models.CheckConstraint(
                name="wishlist_deposit_amount_non_negative",
                condition=Q(amount__gte=0),
            ),
        ]

    def __str__(self):
        return f"{str(self.month)[:7]} deposit {self.amount}"
