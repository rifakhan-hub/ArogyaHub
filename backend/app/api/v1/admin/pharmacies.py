from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.v1.auth import new_user, save
from app.core.deps import get_db, require_admin
from app.core.errors import AppError
from app.db.pagination import paginate
from app.models import Pharmacy, Role, User, VerificationStatus
from app.models.user import utcnow
from app.schemas.common import Page
from app.schemas.doctor import VerifyRequest
from app.schemas.pharmacy import PartnerOut, PharmacyRegisterRequest
from app.services import audit

router = APIRouter(prefix="/admin/pharmacies", tags=["admin: pharmacies"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[PartnerOut])
def list_pharmacies(
    status: VerificationStatus | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(Pharmacy)
    if status:
        query = query.where(Pharmacy.verification_status == status)
    if q:
        q = q.strip()
        query = query.where(
            or_(
                Pharmacy.name.icontains(q),
                Pharmacy.city.icontains(q),
                Pharmacy.pincode.icontains(q),
                Pharmacy.drug_licence_number.icontains(q),
            )
        )
    query = query.order_by(Pharmacy.created_at.desc(), Pharmacy.id.desc())

    pharmacies, total = paginate(db, query, page, page_size)
    return Page(items=[PartnerOut.build(p) for p in pharmacies], total=total, page=page, page_size=page_size)


@router.post("", response_model=PartnerOut, status_code=201)
def add_pharmacy(
    body: PharmacyRegisterRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = new_user(db, body, Role.PHARMACY)
    if db.scalar(select(Pharmacy.id).where(Pharmacy.drug_licence_number == body.drug_licence_number)):
        raise AppError(409, "LICENCE_TAKEN", "Another pharmacy has already registered this drug licence number.")

    pharmacy = Pharmacy(
        owner=user,
        verification_status=VerificationStatus.VERIFIED,
        reviewed_at=utcnow(),
        **body.profile(),
    )
    db.add(pharmacy)
    save(db)
    audit.record(
        db, admin, "pharmacy.added", "pharmacy", pharmacy.id, f"Added partner pharmacy {pharmacy.name}", None, request
    )
    db.commit()
    return PartnerOut.build(pharmacy)


@router.post("/{pharmacy_id}/verify", response_model=PartnerOut)
def verify_pharmacy(
    pharmacy_id: int,
    body: VerifyRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    pharmacy = db.get(Pharmacy, pharmacy_id)
    if not pharmacy:
        raise AppError(404, "NOT_FOUND", "We could not find that pharmacy.")
    if pharmacy.verification_status != VerificationStatus.PENDING:
        raise AppError(409, "ALREADY_REVIEWED", "This pharmacy has already been reviewed.")

    reason = (body.reason or "").strip()
    if body.action == "reject" and len(reason) < 10:
        raise AppError(422, "VALIDATION_ERROR", "Give a reason of at least 10 characters.")

    approved = body.action == "approve"
    pharmacy.verification_status = VerificationStatus.VERIFIED if approved else VerificationStatus.REJECTED
    pharmacy.rejection_reason = None if approved else reason
    pharmacy.reviewed_at = utcnow()
    audit.record(
        db,
        admin,
        "pharmacy.approved" if approved else "pharmacy.rejected",
        "pharmacy",
        pharmacy.id,
        f"{'Approved' if approved else 'Rejected'} {pharmacy.name}",
        None if approved else {"reason": reason},
        request,
    )
    db.commit()
    return PartnerOut.build(pharmacy)
