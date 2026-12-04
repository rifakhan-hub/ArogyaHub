from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_admin
from app.db.pagination import paginate
from app.models import Order, OrderStatus, Pharmacy, User
from app.schemas.common import Page
from app.schemas.shop import OrderOut

router = APIRouter(prefix="/admin/orders", tags=["admin: orders"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[OrderOut])
def list_orders(
    status: OrderStatus | None = None,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(Order).join(Order.patient).join(Order.pharmacy)
    if status:
        query = query.where(Order.status == status)
    if q:
        q = q.strip()
        query = query.where(or_(User.name.icontains(q), Pharmacy.name.icontains(q), Order.delivery_city.icontains(q)))
    query = query.order_by(Order.created_at.desc(), Order.id.desc())

    found, total = paginate(db, query, page, page_size)
    return Page(items=[OrderOut.build(o) for o in found], total=total, page=page, page_size=page_size)
