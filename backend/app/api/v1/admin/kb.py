from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_admin
from app.core.errors import AppError
from app.db.pagination import paginate
from app.models import ArticleStatus, KbArticle, User
from app.models.user import utcnow
from app.schemas.admin_tools import KbArticleIn, KbArticleOut
from app.schemas.common import Page
from app.services import audit
from app.services.kb import CATEGORIES

router = APIRouter(prefix="/admin/kb/articles", tags=["admin: knowledge base"], dependencies=[Depends(require_admin)])


@router.get("", response_model=Page[KbArticleOut])
def list_articles(
    q: str | None = None,
    status: ArticleStatus | None = None,
    category: Literal[CATEGORIES] | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = select(KbArticle)
    if q:
        q = q.strip()
        query = query.where(or_(KbArticle.title.icontains(q), KbArticle.body.icontains(q)))
    if status:
        query = query.where(KbArticle.status == status)
    if category:
        query = query.where(KbArticle.category == category)
    query = query.order_by(KbArticle.updated_at.desc(), KbArticle.id.desc())
    articles, total = paginate(db, query, page, page_size)
    return Page(items=[KbArticleOut.build(a) for a in articles], total=total, page=page, page_size=page_size)


@router.post("", response_model=KbArticleOut, status_code=201)
def create_article(
    body: KbArticleIn, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    article = KbArticle(**body.model_dump(), created_by=admin.id, updated_by=admin.id)
    db.add(article)
    db.flush()
    audit.record(db, admin, "kb.created", "article", article.id, f"Created draft “{article.title}”", None, request)
    db.commit()
    db.refresh(article)
    return KbArticleOut.build(article)


@router.get("/{article_id}", response_model=KbArticleOut)
def get_article(article_id: int, db: Session = Depends(get_db)):
    return KbArticleOut.build(find_article(db, article_id))


@router.put("/{article_id}", response_model=KbArticleOut)
def update_article(
    article_id: int,
    body: KbArticleIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    article = find_article(db, article_id)
    for field, value in body.model_dump().items():
        setattr(article, field, value)
    article.updated_by = admin.id
    audit.record(db, admin, "kb.updated", "article", article.id, f"Edited “{article.title}”", None, request)
    db.commit()
    db.refresh(article)
    return KbArticleOut.build(article)


@router.post("/{article_id}/{action}", response_model=KbArticleOut)
def set_status(
    article_id: int,
    action: Literal["publish", "unpublish"],
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    article = find_article(db, article_id)
    publish = action == "publish"
    article.status = ArticleStatus.PUBLISHED if publish else ArticleStatus.DRAFT
    article.published_at = utcnow() if publish else None
    article.updated_by = admin.id
    verb = "Published" if publish else "Unpublished"
    audit.record(db, admin, f"kb.{action}ed", "article", article.id, f"{verb} “{article.title}”", None, request)
    db.commit()
    db.refresh(article)
    return KbArticleOut.build(article)


@router.delete("/{article_id}", status_code=204)
def delete_article(
    article_id: int, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    article = find_article(db, article_id)
    if article.status == ArticleStatus.PUBLISHED:
        raise AppError(409, "ARTICLE_PUBLISHED", "Unpublish the article before deleting it.")
    audit.record(db, admin, "kb.deleted", "article", article.id, f"Deleted “{article.title}”", None, request)
    db.delete(article)
    db.commit()


def find_article(db: Session, article_id: int) -> KbArticle:
    article = db.get(KbArticle, article_id)
    if not article:
        raise AppError(404, "NOT_FOUND", "We could not find that article.")
    return article
