from app.models.catalog import Category, Product, ProductImage, Variant
from app.models.commerce import (
    Cart,
    CartItem,
    Order,
    OrderItem,
    OrderStatus,
    Payment,
    PaymentMethod,
    PaymentStatus,
    RevokedToken,
    StoreSettings,
)
from app.models.custom import CustomEvent, CustomRequest, CustomStatus, Quote
from app.models.user import Address, Role, User

DOCUMENT_MODELS = [User, Category, Product, Cart, Order, StoreSettings, RevokedToken, CustomRequest]

__all__ = [
    "Address", "Cart", "CartItem", "Category", "CustomEvent", "CustomRequest", "CustomStatus", "DOCUMENT_MODELS", "Order", "OrderItem",
    "OrderStatus", "Payment", "PaymentMethod", "PaymentStatus", "Product", "ProductImage",
    "Quote", "RevokedToken", "Role", "StoreSettings", "User", "Variant",
]
