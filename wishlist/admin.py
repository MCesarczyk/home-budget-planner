from django.contrib import admin

from .models import Wishlist, WishlistItem


@admin.register(Wishlist)
class WishlistAdmin(admin.ModelAdmin):
    list_display = ("__str__", "purpose")


@admin.register(WishlistItem)
class WishlistItemAdmin(admin.ModelAdmin):
    list_display = ("month", "name", "kind", "amount", "is_bought")
    list_filter = ("kind", "is_bought")
    ordering = ("month", "name")
