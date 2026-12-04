from datetime import datetime, time
from math import asin, cos, radians, sin, sqrt
from urllib.parse import urlencode

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Pharmacy, VerificationStatus
from app.schemas.pharmacy import PharmacyOut
from app.services.slots import IST

SAME_PLACE_KM = 0.06


def now_in_india() -> datetime:
    return datetime.now(IST).replace(tzinfo=None)


def is_open(pharmacy: Pharmacy, now: time) -> bool:
    if pharmacy.open_24_hours:
        return True
    if not pharmacy.opens_at or not pharmacy.closes_at:
        return False
    if pharmacy.opens_at < pharmacy.closes_at:
        return pharmacy.opens_at <= now < pharmacy.closes_at
    return now >= pharmacy.opens_at or now < pharmacy.closes_at


def hours_text(pharmacy: Pharmacy) -> str:
    if pharmacy.open_24_hours or not pharmacy.opens_at or not pharmacy.closes_at:
        return "Open 24 hours"
    return f"{pharmacy.opens_at:%H:%M} – {pharmacy.closes_at:%H:%M}"


def distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    lat1, lng1, lat2, lng2 = map(radians, (lat1, lng1, lat2, lng2))
    a = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
    return 6371 * 2 * asin(sqrt(a))


def maps_link(lat: float, lng: float) -> str:
    return "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": f"{lat},{lng}"})


def partner_out(pharmacy: Pharmacy, distance: float | None = None) -> PharmacyOut:
    return PharmacyOut(
        id=f"partner-{pharmacy.id}",
        source="partner",
        partner_id=str(pharmacy.id),
        name=pharmacy.name,
        address=f"{pharmacy.address}, {pharmacy.city} {pharmacy.pincode}",
        phone=pharmacy.phone,
        latitude=pharmacy.latitude,
        longitude=pharmacy.longitude,
        open_now=is_open(pharmacy, now_in_india().time()),
        hours=hours_text(pharmacy),
        maps_url=maps_link(pharmacy.latitude, pharmacy.longitude),
        delivery_fee=pharmacy.delivery_fee,
        distance_km=round(distance, 1) if distance is not None else None,
    )


def google_out(place: dict, lat: float | None = None, lng: float | None = None) -> PharmacyOut | None:
    location = place.get("location") or {}
    if "latitude" not in location or "longitude" not in location:
        return None
    today = now_in_india().weekday()
    days = (place.get("regularOpeningHours") or {}).get("weekdayDescriptions") or []
    hours = days[today].split(": ", 1)[-1] if len(days) == 7 else None
    distance = distance_km(lat, lng, location["latitude"], location["longitude"]) if lat is not None else None
    return PharmacyOut(
        id=place["id"],
        source="google",
        name=(place.get("displayName") or {}).get("text") or "Pharmacy",
        address=place.get("formattedAddress") or "Address not listed",
        phone=place.get("nationalPhoneNumber"),
        latitude=location["latitude"],
        longitude=location["longitude"],
        open_now=(place.get("currentOpeningHours") or {}).get("openNow"),
        hours=hours,
        rating=place.get("rating"),
        rating_count=place.get("userRatingCount"),
        maps_url=place.get("googleMapsUri") or maps_link(location["latitude"], location["longitude"]),
        distance_km=round(distance, 1) if distance is not None else None,
    )


def merge(partners: list[PharmacyOut], google: list[PharmacyOut]) -> list[PharmacyOut]:
    merged = list(partners)
    for place in google:
        twin = next(
            (
                p
                for p in partners
                if distance_km(p.latitude, p.longitude, place.latitude, place.longitude) <= SAME_PLACE_KM
            ),
            None,
        )
        if twin:
            twin.rating, twin.rating_count, twin.maps_url = place.rating, place.rating_count, place.maps_url
        else:
            merged.append(place)
    return merged


def verified_partners():
    return select(Pharmacy).where(Pharmacy.verification_status == VerificationStatus.VERIFIED)


def nearby_partners(db: Session, lat: float, lng: float, radius_km: float) -> list[PharmacyOut]:
    dlat = radius_km / 111
    dlng = radius_km / (111 * max(cos(radians(lat)), 0.01))
    candidates = db.scalars(
        verified_partners().where(
            Pharmacy.latitude.between(lat - dlat, lat + dlat),
            Pharmacy.longitude.between(lng - dlng, lng + dlng),
        )
    ).all()
    found = [(p, distance_km(lat, lng, p.latitude, p.longitude)) for p in candidates]
    return [partner_out(p, d) for p, d in found if d <= radius_km]


def matching_partners(db: Session, text: str | None) -> list[PharmacyOut]:
    query = verified_partners()
    if text:
        query = query.where(
            or_(
                Pharmacy.name.icontains(text),
                Pharmacy.address.icontains(text),
                Pharmacy.city.icontains(text),
                Pharmacy.pincode.icontains(text),
            )
        )
    return [partner_out(p) for p in db.scalars(query.order_by(Pharmacy.name).limit(100)).all()]
