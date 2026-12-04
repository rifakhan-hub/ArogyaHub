from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.schemas.pharmacy import PharmacyListOut
from app.services import places
from app.services.pharmacies import google_out, matching_partners, merge, nearby_partners

router = APIRouter(prefix="/pharmacies", tags=["pharmacies"])


@router.get("/nearby", response_model=PharmacyListOut)
def nearby_pharmacies(
    lat: float = Query(ge=-90, le=90),
    lng: float = Query(ge=-180, le=180),
    radius_km: float = Query(5, ge=1, le=10),
    db: Session = Depends(get_db),
):
    found = places.nearby_places(lat, lng, radius_km)
    google = [p for p in (google_out(place, lat, lng) for place in found or []) if p and p.distance_km <= radius_km]
    items = merge(nearby_partners(db, lat, lng, radius_km), google)
    return PharmacyListOut(items=sorted(items, key=lambda p: p.distance_km or 0), live=found is not None)


@router.get("", response_model=PharmacyListOut)
def search_pharmacies(q: str | None = Query(None, max_length=100), db: Session = Depends(get_db)):
    q = (q or "").strip()
    found = places.search_places(q) if q else []
    google = [p for p in (google_out(place) for place in found or []) if p]
    return PharmacyListOut(items=merge(matching_partners(db, q), google), live=found is not None)
