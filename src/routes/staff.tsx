import { useRef, useState, type FormEvent } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Ban, Eye, History, KeyRound, Mail, Pencil, Play, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/nexlock/PageHeader";
import { DataTable, type Column, type RowAction } from "@/components/nexlock/DataTable";
import { DetailsDialog } from "@/components/nexlock/DetailsDialog";
import { StatusBadge } from "@/components/nexlock/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { session } from "@/lib/session";

export const Route = createFileRoute("/staff")({
  head: () => ({ meta: [{ title: "Staff — Nexus Console" }] }),
  component: StaffGate,
});

interface Dealer {
  id: string;
  code: string;
  name: string;
  contact: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  status: string;
}
interface Account {
  id: string;
  name: string;
  email: string;
  status: string;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}
interface Row {
  dealer: Dealer;
  account: Account;
  dealerName: string;
  dealerId: string;
  dealerCode: string;
  email: string;
  phone: string;
  status: string;
  devices: number;
  role: string;
  createdAt: string;
}
type Action = "profile" | "edit" | "password" | "email" | "status" | "permissions" | "history";
type Selection = { row: Row; action: Action };
type Result<T> = { data: T };

async function listAll<T>(path: string, signal: AbortSignal) {
  const records: T[] = [];
  let page = 1;
  let pages: number;
  do {
    const response = await apiClient.get<Result<T[]> & { meta: { totalPages: number } }>(
      path + "?limit=100&sortBy=id&page=" + page,
      { signal },
    );
    records.push(...response.data);
    pages = response.meta.totalPages;
    page++;
  } while (page <= pages);
  return records;
}

async function loadAccounts(signal: AbortSignal) {
  const dealers = await listAll<Dealer>("/dealers", signal);
  const rows: Row[] = [];
  // Bound concurrent requests because staff lists are scoped to individual dealers.
  for (let index = 0; index < dealers.length; index += 6) {
    const batch = await Promise.all(
      dealers.slice(index, index + 6).map(async (dealer) => {
        const accounts = await listAll<Account>("/dealers/" + dealer.id + "/staff", signal);
        if (!accounts.length) return [];
        const devices = await apiClient.get<{ meta: { pagination: { total: number } } }>(
          "/devices?limit=1&dealerId=" + dealer.id,
          { signal },
        );
        return accounts.map((account) => ({
          dealer,
          account,
          dealerName: dealer.name,
          dealerId: dealer.id,
          dealerCode: dealer.code,
          email: account.email,
          phone: dealer.phone,
          status: account.status,
          devices: devices.meta.pagination.total,
          // DealerStaff sign-ins always receive this role. Individual access is permission-based.
          role: "Dealer Staff",
          createdAt: account.createdAt,
        }));
      }),
    );
    rows.push(...batch.flat());
  }
  return rows;
}

const date = (value: string) => new Date(value).toLocaleString();
const columns: Column<Row>[] = [
  { key: "dealerName", header: "Dealer Name", sortable: true },
  { key: "dealerCode", header: "Dealer ID", sortable: true },
  { key: "email", header: "Registered Email", sortable: true },
  { key: "phone", header: "Mobile Number", sortable: true },
  {
    key: "username",
    header: "Username",
    accessor: (r) => r.email,
    render: (r) => r.email,
    sortable: true,
  },
  { key: "passwordStatus", header: "Password Status", render: () => "Unavailable" },
  { key: "role", header: "Assigned Role", sortable: true },
  {
    key: "status",
    header: "Account Status",
    sortable: true,
    render: (r) => <StatusBadge status={r.status} />,
  },
  { key: "devices", header: "Total Assigned Devices", sortable: true },
  {
    key: "createdAt",
    header: "Account Creation Date",
    sortable: true,
    render: (r) => date(r.createdAt),
  },
  { key: "lastLogin", header: "Last Login", render: () => "Unavailable" },
];

function QueryError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      {error.message}
      <Button type="button" variant="outline" size="sm" onClick={retry}>
        Retry
      </Button>
    </div>
  );
}

function StaffGate() {
  const user = session.getUser();
  const eligible = user?.role === "Super Admin" && !user.isStaff;
  const profile = useQuery({
    queryKey: ["staff-access", user?.id],
    queryFn: ({ signal }) =>
      apiClient
        .get<Result<{ role: { name: string } }>>("/auth/profile", { signal })
        .then((r) => r.data.role.name),
    enabled: eligible,
    gcTime: 0,
    retry: false,
  });
  if (!eligible) return <Navigate to="/" replace />;
  if (profile.error) return <QueryError error={profile.error} retry={() => profile.refetch()} />;
  if (profile.isPending) return <p role="status">Checking access…</p>;
  if (profile.data !== "Super Admin") return <Navigate to="/" replace />;
  return <StaffDashboard userId={user.id} />;
}

function Filter({
  label,
  values,
  value,
  change,
}: {
  label: string;
  values: string[];
  value: string;
  change: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-label={label} className="w-auto min-w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All {label}</SelectItem>
        {values.map((item) => (
          <SelectItem key={item} value={item}>
            {item}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function StaffDashboard({ userId }: { userId: string }) {
  const accounts = useQuery({
    queryKey: ["staff-directory", userId],
    queryFn: ({ signal }) => loadAccounts(signal),
    gcTime: 0,
  });
  const [selection, select] = useState<Selection | null>(null);
  const [status, setStatus] = useState("all");
  const [role, setRole] = useState("all");
  const rows = accounts.data ?? [];
  const action = (kind: Action) => (row: Row) => select({ row, action: kind });
  const actions: RowAction<Row>[] = [
    { label: "View Complete Profile", icon: Eye, onClick: action("profile") },
    { label: "Edit Dealer Details", icon: Pencil, onClick: action("edit") },
    { label: "Reset Password", icon: KeyRound, onClick: action("password") },
    { label: "Change Login Email", icon: Mail, onClick: action("email") },
    {
      label: "Activate Account",
      icon: Play,
      onClick: action("status"),
      show: (r) => r.status !== "active",
    },
    {
      label: "Deactivate Account",
      icon: Ban,
      onClick: action("status"),
      show: (r) => r.status === "active",
      destructive: true,
    },
    { label: "Manage Permissions", icon: ShieldCheck, onClick: action("permissions") },
    { label: "View Activity History", icon: History, onClick: action("history") },
  ];
  return (
    <div className="min-w-0 space-y-7 animate-fade-up">
      <PageHeader
        title="Staff"
        description="Manage dealer accounts and sign-in access."
        breadcrumbs={[{ label: "Nexus", to: "/" }, { label: "Staff" }]}
      />
      {accounts.error ? (
        <QueryError error={accounts.error} retry={() => accounts.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rowKey={(r) => r.account.id}
          rowActions={actions}
          loading={accounts.isPending}
          data={rows.filter(
            (r) => (status === "all" || r.status === status) && (role === "all" || r.role === role),
          )}
          searchKeys={["dealerName", "dealerId", "dealerCode", "email", "phone"]}
          searchPlaceholder="Search name, dealer ID, email or mobile"
          filters={
            <>
              <Filter
                label="statuses"
                values={[...new Set(rows.map((r) => r.status))]}
                value={status}
                change={setStatus}
              />
              <Filter
                label="roles"
                values={[...new Set(rows.map((r) => r.role))]}
                value={role}
                change={setRole}
              />
            </>
          }
        />
      )}
      {selection && (
        <AccountDialog
          {...selection}
          close={() => select(null)}
          saved={() => {
            select(null);
            void accounts.refetch();
          }}
        />
      )}
    </div>
  );
}

interface AuditEvent {
  id: string;
  actorEmail: string;
  action: string;
  targetId: string;
  createdAt: string;
}
async function loadAudit(row: Row, signal: AbortSignal) {
  const events: AuditEvent[] = [];
  let page = 1;
  let pages: number;
  do {
    const { data } = await apiClient.get<
      Result<{ items: AuditEvent[]; pagination: { pages: number } }>
    >("/bi/audit-trail?category=dealer&limit=100&page=" + page, { signal });
    events.push(
      ...data.items.filter((e) => e.targetId === row.account.id || e.targetId === row.dealerId),
    );
    pages = data.pagination.pages;
    page++;
  } while (page <= pages);
  return events;
}

const dealerFields = [
  ["name", "Dealer name"],
  ["contact", "Contact person"],
  ["email", "Business email"],
  ["phone", "Mobile number"],
  ["city", "City"],
  ["state", "State code"],
] as const;

function AccountDialog({
  row,
  action,
  close,
  saved,
}: Selection & { close: () => void; saved: () => void }) {
  const { account, dealer } = row;
  const path = "/dealers/" + dealer.id + "/staff/" + account.id;
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const catalog = useQuery({
    queryKey: ["staff-permission-catalog"],
    queryFn: ({ signal }) =>
      apiClient
        .get<Result<{ items: { key: string }[] }[]>>("/roles/permissions", { signal })
        .then((r) => r.data.flatMap((group) => group.items.map((p) => p.key))),
    enabled: action === "permissions",
    gcTime: 0,
  });
  const audit = useQuery({
    queryKey: ["dealer-staff-audit", dealer.id, account.id],
    queryFn: ({ signal }) => loadAudit(row, signal),
    enabled: action === "history",
    gcTime: 0,
  });
  const titles = {
    edit: "Edit Dealer Details",
    email: "Change Login Email",
    password: "Reset Password",
    permissions: "Manage Permissions",
    status: account.status === "active" ? "Deactivate Account" : "Activate Account",
    history: "Activity History",
    profile: "Complete Profile",
  };
  const identity = dealer.name + " · " + account.email;
  if (action === "profile")
    return (
      <DetailsDialog
        open
        onOpenChange={close}
        title={account.name}
        subtitle={identity}
        fields={[
          ...columns.map((c) => ({
            label: c.header,
            value: c.render ? c.render(row) : String(row[c.key as keyof Row]),
          })),
          { label: "Account ID", value: account.id },
          { label: "Dealer record ID", value: dealer.id },
          { label: "Contact person", value: dealer.contact },
          { label: "Business email", value: dealer.email },
          { label: "Location", value: [dealer.city, dealer.state].filter(Boolean).join(", ") },
          { label: "Dealer status", value: dealer.status },
          { label: "Account updated", value: date(account.updatedAt) },
          {
            label: "Granted permissions",
            value: account.permissions.join(", ") || "None",
            colSpan: 2,
          },
        ]}
      />
    );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const form = event.currentTarget;
    sending.current = true;
    setBusy(true);
    try {
      if (action === "password") {
        const password = form.elements.namedItem("newPassword") as HTMLInputElement;
        const confirm = form.elements.namedItem("confirmPassword") as HTMLInputElement;
        if (password.value !== confirm.value) {
          toast.error("Passwords must match");
          return;
        }
        const request = apiClient.post(path + "/reset-password", { password: password.value });
        form.reset();
        await request;
      } else if (action === "status") {
        await apiClient.patch(path + (account.status === "active" ? "/deactivate" : "/activate"));
      } else {
        const data = new FormData(form);
        if (action === "email") await apiClient.put(path, { email: data.get("email") });
        if (action === "permissions")
          await apiClient.put(path, { permissions: data.getAll("permission") });
        if (action === "edit") {
          const changes = dealerFields.filter(([key]) => data.get(key) !== dealer[key]);
          if (!changes.length) {
            close();
            return;
          }
          await apiClient.put(
            "/dealers/" + dealer.id,
            Object.fromEntries(changes.map(([key]) => [key, data.get(key)])),
          );
        }
      }
      toast.success("Changes saved", { description: identity });
      saved();
    } catch (error) {
      toast.error("Could not save changes", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !sending.current) close();
      }}
    >
      <DialogContent className="card-elevated max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titles[action]}</DialogTitle>
          <DialogDescription>{identity}</DialogDescription>
        </DialogHeader>
        {action === "history" ? (
          <>
            {audit.error ? (
              <QueryError error={audit.error} retry={() => audit.refetch()} />
            ) : audit.isPending ? (
              <p>Loading activity…</p>
            ) : audit.data?.length ? (
              <ul className="space-y-3">
                {audit.data.map((e) => (
                  <li key={e.id} className="rounded-xl border border-border p-3 text-sm">
                    <strong>{e.action}</strong>
                    <div>{e.actorEmail}</div>
                    <time>{date(e.createdAt)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No administrative actions recorded for this account or dealer.</p>
            )}
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {action === "edit" &&
              dealerFields.map(([key, label]) => (
                <label key={key} className="block text-sm">
                  {label}
                  <Input
                    name={key}
                    defaultValue={dealer[key]}
                    required
                    type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                  />
                </label>
              ))}
            {action === "email" && (
              <label className="block text-sm">
                New sign-in email
                <Input name="email" type="email" required defaultValue={account.email} />
              </label>
            )}
            {action === "password" && (
              <>
                <label className="block text-sm">
                  New password
                  <Input
                    type="password"
                    name="newPassword"
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                </label>
                <label className="block text-sm">
                  Confirm new password
                  <Input
                    type="password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                </label>
              </>
            )}
            {action === "status" && (
              <p className="text-sm">
                {account.status === "active"
                  ? "Prevent new sign-ins for this account?"
                  : "Allow this account to sign in?"}
              </p>
            )}
            {action === "permissions" &&
              (catalog.error ? (
                <QueryError error={catalog.error} retry={() => catalog.refetch()} />
              ) : catalog.isPending ? (
                <p>Loading permissions…</p>
              ) : (
                <fieldset className="grid gap-2">
                  <legend className="mb-2 text-sm font-semibold">Granted permissions</legend>
                  {[...new Set([...account.permissions, ...(catalog.data ?? [])])]
                    .sort()
                    .map((key) => (
                      <label key={key} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="permission"
                          value={key}
                          defaultChecked={account.permissions.includes(key)}
                        />
                        {key}
                      </label>
                    ))}
                </fieldset>
              ))}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy || (action === "permissions" && !catalog.isSuccess)}
              >
                {busy ? "Saving…" : "Confirm " + titles[action].toLowerCase()}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
