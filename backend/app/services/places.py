import httpx

from app.core.config import settings

API_URL = "https://places.googleapis.com/v1"
FIELDS = ",".join(
    f"places.{field}"
    for field in (
        "id",
        "displayName",
        "formattedAddress",
        "location",
        "nationalPhoneNumber",
        "currentOpeningHours.openNow",
        "regularOpeningHours.weekdayDescriptions",
        "rating",
        "userRatingCount",
        "googleMapsUri",
    )
)


def request(path: str, body: dict) -> list[dict] | None:
    if not settings.GOOGLE_MAPS_API_KEY:
        return None
    headers = {"X-Goog-Api-Key": settings.GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": FIELDS}
    try:
        res = httpx.post(f"{API_URL}/{path}", json=body, headers=headers, timeout=10)
        res.raise_for_status()
        return res.json().get("places", [])
    except (httpx.HTTPError, ValueError):
        return None


def nearby_places(lat: float, lng: float, radius_km: float) -> list[dict] | None:
    body = {
        "includedTypes": ["pharmacy"],
        "maxResultCount": 20,
        "rankPreference": "DISTANCE",
        "languageCode": "en",
        "locationRestriction": {
            "circle": {"center": {"latitude": lat, "longitude": lng}, "radius": radius_km * 1000},
        },
    }
    return request("places:searchNearby", body)


def search_places(text: str) -> list[dict] | None:
    body = {"textQuery": f"pharmacy in {text}", "includedType": "pharmacy", "pageSize": 20, "regionCode": "IN"}
    return request("places:searchText", body)
