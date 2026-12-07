import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { downloadAuditLog } from "@/api/admin";
import type { ApiError } from "@/api/client";
import type { AuditEvent, Paginated } from "@/api/types";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, SearchBox, Select } from "@/components/ui/Input";
import { DetailList, PanelBody, PanelHeader, SidePanel } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { type Column, Table } from "@/components/ui/Table";
import { useApi } from "@/hooks/useApi";
import { useDebounced } from "@/hooks/useDebounced";
import { formatTimestamp } from "@/lib/dates";
import { AREA_LABELS, AreaBadge } from "./activity";

const PAGE_SIZE = 25;

const AREA_OPTIONS = [
  { value: "", label: "All areas" },
  ...Object.entries(AREA_LABELS).map(([value, label]) => ({ value, label })),
];

const COLUMNS: Column<AuditEvent>[] = [
  {
    header: "Time (IST)",
    cell: (e) => formatTimestamp(e.created_at),
    className: "whitespace-nowrap",
  },
  { header: "Admin", cell: (e) => e.actor_name },
  { header: "Area", cell: (e) => <AreaBadge action={e.action} /> },
  { header: "What happened", cell: (e) => e.summary },
  { header: "IP address", cell: (e) => e.ip_address ?? "—" },
];

export default function AuditPage() {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [exporting, setExporting] = useState(false);
  const q = useDebounced(query, 300);
  const filters = { q, area, from, to };
  const { data, loading, error, reload } = useApi<Paginated<AuditEvent>>("/admin/audit", {
    ...filters,
    page,
    page_size: PAGE_SIZE,
  });

  function change(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setPage(1);
    };
  }

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadAuditLog(filters);
      toast.success("Audit log downloaded");
      reload();
    } catch (err) {
      toast.error((err as ApiError).message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <title>Audit log · AarogyaHub Admin</title>
      <PageHeader
        title="Audit log"
        description="Every admin action and admin sign-in, newest first. Entries can't be edited or deleted."
        actions={
          <Button variant="outline" loading={exporting} onClick={exportCsv}>
            <Download aria-hidden /> Export CSV
          </Button>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox
          value={query}
          onChange={change(setQuery)}
          placeholder="Search admin, name or ID"
        />
        <Select
          aria-label="Area"
          value={area}
          options={AREA_OPTIONS}
          onChange={change(setArea)}
          className="w-48"
        />
        <div className="text-small text-muted flex items-center gap-2">
          <label htmlFor="audit-from">From</label>
          <Input
            id="audit-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => change(setFrom)(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="text-small text-muted flex items-center gap-2">
          <label htmlFor="audit-to">To</label>
          <Input
            id="audit-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => change(setTo)(e.target.value)}
            className="w-40"
          />
        </div>
      </div>
      <Card className="overflow-hidden">
        <Table
          caption="Audit log"
          columns={COLUMNS}
          rows={data?.items}
          loading={loading}
          error={error}
          onRetry={reload}
          onRowClick={setSelected}
          activeId={selected?.id}
        />
      </Card>
      {data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onChange={setPage} />
      )}

      <SidePanel open={selected !== null} onClose={() => setSelected(null)} label="Audit entry">
        {selected && (
          <>
            <PanelHeader>
              <h2 className="text-h3 font-semibold">{selected.summary}</h2>
              <AreaBadge action={selected.action} />
            </PanelHeader>
            <PanelBody>
              <DetailList
                items={[
                  ["Time (IST)", formatTimestamp(selected.created_at)],
                  ["Admin", selected.actor_name],
                  ["Action", <code key="action">{selected.action}</code>],
                  [
                    "Target",
                    `${selected.target_type}${selected.target_id ? ` #${selected.target_id}` : ""}`,
                  ],
                  ["IP address", selected.ip_address ?? "—"],
                  ...Object.entries(selected.details ?? {}).map(
                    ([key, value]): [string, React.ReactNode] => [
                      key.replaceAll("_", " "),
                      Array.isArray(value) ? value.join(", ") || "—" : String(value || "—"),
                    ],
                  ),
                ]}
              />
            </PanelBody>
          </>
        )}
      </SidePanel>
    </div>
  );
}
