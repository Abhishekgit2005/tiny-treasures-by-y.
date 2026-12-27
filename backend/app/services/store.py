from app.models import StoreSettings
from app.schemas.commerce import StoreSettingsOut


async def get_store_settings() -> StoreSettings:
    doc = await StoreSettings.find_one(StoreSettings.key == "store")
    if doc is None:
        doc = StoreSettings()
        try:
            await doc.insert()
        except Exception:  # lost a race with another worker creating the singleton
            doc = await StoreSettings.find_one(StoreSettings.key == "store")
    return doc


def delivery_charge_for(settings: StoreSettings, subtotal: int) -> int:
    if settings.free_delivery_threshold is not None and subtotal >= settings.free_delivery_threshold:
        return 0
    return settings.delivery_charge


def settings_out(doc: StoreSettings) -> StoreSettingsOut:
    return StoreSettingsOut.model_validate(doc.model_dump())
