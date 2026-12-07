import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { deleteArticle, saveArticle, setArticlePublished } from "@/api/admin";
import type { ApiError } from "@/api/client";
import type { ArticleCategory, KbArticle, Paginated } from "@/api/types";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input, SearchBox, Select, Textarea } from "@/components/ui/Input";
import { PanelBody, PanelFooter, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { type Column, Table } from "@/components/ui/Table";
import { refreshData, useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatDateTime } from "@/lib/dates";

const PAGE_SIZE = 20;
const BODY_LIMIT = 5000;

const CATEGORY_LABELS: Record<ArticleCategory, string> = {
  booking: "Booking",
  payments: "Payments and refunds",
  reports: "Reports and scans",
  video: "Video consultations",
  pharmacy: "Medicines and pharmacies",
  account: "Account and sign-in",
  ai: "AI features",
  health: "Health information",
};

const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const STATUS_OPTIONS = [
  { value: "", label: "All articles" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Drafts" },
];

function StatusBadge({ status }: { status: KbArticle["status"] }) {
  return (
    <Badge tone={status === "published" ? "success" : "neutral"}>
      {status === "published" ? "Published" : "Draft"}
    </Badge>
  );
}

const COLUMNS: Column<KbArticle>[] = [
  { header: "Title", cell: (a) => <span className="font-semibold">{a.title}</span> },
  { header: "Category", cell: (a) => CATEGORY_LABELS[a.category] },
  { header: "Status", cell: (a) => <StatusBadge status={a.status} /> },
  { header: "Last edit", cell: (a) => `${formatDateTime(a.updated_at)} · ${a.updated_by ?? "—"}` },
];

export default function KnowledgeBasePage() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<KbArticle | "new" | null>(null);
  const q = useDebounced(query, 300);
  const { data, loading, error, reload } = useApi<Paginated<KbArticle>>("/admin/kb/articles", {
    q,
    status,
    category,
    page,
    page_size: PAGE_SIZE,
  });

  return (
    <div className="flex flex-col gap-6">
      <title>Knowledge base · AarogyaHub Admin</title>
      <PageHeader
        title="Knowledge base"
        description="Help articles the home page chatbot uses to answer questions about AarogyaHub. Only published articles are used."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New article
          </Button>
        }
      />
      <div className="flex flex-wrap gap-3">
        <SearchBox
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
          placeholder="Search titles and text"
        />
        <Select
          aria-label="Status"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          className="w-40"
        />
        <Select
          aria-label="Category"
          value={category}
          options={[{ value: "", label: "All categories" }, ...CATEGORY_OPTIONS]}
          onChange={(value) => {
            setCategory(value);
            setPage(1);
          }}
          className="w-56"
        />
      </div>
      <Card className="overflow-hidden">
        <Table
          caption="Articles"
          columns={COLUMNS}
          rows={data?.items}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={setEditing}
          activeId={editing && editing !== "new" ? editing.id : null}
        />
      </Card>
      {data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
      )}

      <SidePanel
        open={editing !== null}
        onClose={() => setEditing(null)}
        label={editing === "new" ? "New article" : "Edit article"}
      >
        {editing && (
          <ArticleEditor
            key={editing === "new" ? "new" : editing.id}
            article={editing === "new" ? null : editing}
            onSaved={setEditing}
            onClose={() => setEditing(null)}
          />
        )}
      </SidePanel>
    </div>
  );
}

function ArticleEditor({
  article,
  onSaved,
  onClose,
}: {
  article: KbArticle | null;
  onSaved: (article: KbArticle) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(article?.title ?? "");
  const [category, setCategory] = useState<ArticleCategory>(article?.category ?? "booking");
  const [body, setBody] = useState(article?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const changed =
    !article || title !== article.title || category !== article.category || body !== article.body;

  async function run(action: () => Promise<KbArticle | void>, success: string) {
    setBusy(true);
    setError("");
    try {
      const saved = await action();
      toast.success(success);
      refreshData();
      if (saved) onSaved(saved);
      else onClose();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PanelHeader>
        <div className="flex flex-col items-start gap-1">
          <h2 className="text-h3 font-semibold">{article ? "Edit article" : "New article"}</h2>
          {article && <StatusBadge status={article.status} />}
        </div>
      </PanelHeader>
      <PanelBody>
        <Field
          label="Title"
          id="kb-title"
          hint="5 to 200 characters. Write it the way a patient would ask."
        >
          <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Category" id="kb-category">
          <Select
            value={category}
            options={CATEGORY_OPTIONS}
            onChange={(value) => setCategory(value as ArticleCategory)}
          />
        </Field>
        <Field
          label="Article"
          id="kb-body"
          hint={`${body.length} / ${BODY_LIMIT} characters. Plain text. Only facts about AarogyaHub: never medical advice.`}
        >
          <Textarea
            rows={12}
            value={body}
            maxLength={BODY_LIMIT}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
      </PanelBody>
      <PanelFooter>
        {article && article.status === "draft" && (
          <Button
            variant={confirmDelete ? "danger" : "danger-ghost"}
            disabled={busy}
            className="sm:mr-auto"
            onClick={() =>
              confirmDelete
                ? run(() => deleteArticle(article.id), "Article deleted")
                : setConfirmDelete(true)
            }
          >
            {confirmDelete ? "Delete for good" : "Delete"}
          </Button>
        )}
        {article && !changed && (
          <Button
            variant="outline"
            loading={busy}
            onClick={() =>
              run(
                () => setArticlePublished(article.id, article.status === "draft"),
                article.status === "draft" ? "Article published" : "Article moved to drafts",
              )
            }
          >
            {article.status === "draft" ? "Publish" : "Unpublish"}
          </Button>
        )}
        <Button
          loading={busy}
          disabled={!changed}
          onClick={() =>
            run(
              () => saveArticle(article?.id ?? null, { title, category, body }),
              article ? "Changes saved" : "Draft saved",
            )
          }
        >
          {article ? "Save changes" : "Save draft"}
        </Button>
      </PanelFooter>
    </>
  );
}
