/**
 * Ledgerly's branches as the Git tab's /git/branches endpoint returns them: an epic branch per
 * epic, a feature branch per ticket, the pull request for the refunds epic and the commit graph.
 * The marketing capture serves this to the real Git tab (the scratch app has no repository).
 * Branch names and ticket states match seed.ts.
 */
// Stable, realistic-looking SHAs: a fixed hex walk per commit number.
const sha = (n) => Array.from({ length: 40 }, (_, i) => "0123456789abcdef"[(n * 2654435761 + i * 40503 + (i * i * n)) % 16]).join("");
const at = (day, hour) => `2026-11-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`;

const integrated = (behind = 0) => ({ status: "integrated", ahead: 0, behind, evidence: "Head commit is contained in the destination" });
const pending = (ahead, behind = 0) => ({ status: "not_integrated", ahead, behind, evidence: "Commits not yet in the destination" });

// Commit graph: main, two epic branches cut from it, ticket branches cut from the epics.
const C = [
  // main
  [1, [], "Initial Ledgerly app: invoices, customers, Stripe and Xero clients", at(10, 9)],
  [2, [1], "Invoices table, filters and stats", at(14, 11)],
  [3, [2], "Xero client: token refresh and rate limits", at(18, 15)],
  // epic/led-e2-refunds-with-approval
  [10, [3], "LED-6 RefundRequest model, API and approval states", at(24, 10)],
  [11, [10], "LED-7 Refund drawer on the invoices page", at(27, 16)],
  [12, [11], "LED-8 Approver email with one-click approve", at(28, 14)],
  [13, [11], "LED-9 Stripe refund with idempotency and credit-note webhook", at(29, 11)],
  [14, [11], "LED-10 Refund audit trail on the invoice (in progress)", at(30, 17)],
  // epic/led-e1-customer-portal
  [20, [3], "LED-1 Magic-link sign-in for customer contacts", at(25, 12)],
  [21, [20], "LED-2 Invoice list scoped to the signed-in company", at(26, 15)],
  [22, [21], "LED-3 Invoice detail with PDF download", at(29, 13)],
  [23, [21], "LED-4 Pay by card with Stripe Checkout (in progress)", at(30, 18)],
];
const nodes = C.map(([n, parents, summary, committedAt]) => ({ sha: sha(n), parents: parents.map(sha), summary, committedAt }));

const t = (id, name, branch, head, destination, integration, extra = {}) => ({
  id, name, branch, headSha: head ? sha(head) : null, baseSha: sha(3), refState: branch ? "present" : "no_branch",
  destination, integration, activeUse: {}, pullRequests: [], ...extra,
});

const E1 = "epic/led-e1-customer-portal", E2 = "epic/led-e2-refunds-with-approval", E3 = "epic/led-e3-xero-two-way-sync";
const unknown = { status: "unknown", ahead: null, behind: null, evidence: "No branch yet" };

const pr = { id: 12, title: "LED-E2 Refunds with approval", url: "https://github.com/northwind/ledgerly/pull/12", source: E2, sourceRepo: "northwind/ledgerly", destination: "main", headSha: sha(11), draft: false };

const e1Tickets = [
  t("led-1", "LED-1 Magic-link sign-in for customer contacts", "feature/led-1", 20, E1, integrated(3)),
  t("led-2", "LED-2 Invoice list scoped to the signed-in company", "feature/led-2", 21, E1, integrated(2)),
  t("led-3", "LED-3 Invoice detail with PDF download", "feature/led-3", 22, E1, pending(1), { activeUse: { preview: true } }),
  t("led-4", "LED-4 Pay an invoice by card with Stripe Checkout", "feature/led-4", 23, E1, pending(1), { activeUse: { build: true } }),
  t("led-5", "LED-5 Portal branding: logo and colours per organisation", null, null, E1, unknown),
];
const e2Tickets = [
  t("led-6", "LED-6 RefundRequest model, API and approval states", "feature/led-6", 10, E2, integrated(1)),
  t("led-7", "LED-7 Refund drawer on the invoices page", "feature/led-7", 11, E2, integrated(0)),
  t("led-8", "LED-8 Approver notification and one-click approve", "feature/led-8", 12, E2, pending(1), { activeUse: { preview: true } }),
  t("led-9", "LED-9 Stripe refund with idempotency and webhook credit note", "feature/led-9", 13, E2, pending(1)),
  t("led-10", "LED-10 Refund audit trail on the invoice", "feature/led-10", 14, E2, pending(1), { activeUse: { build: true } }),
];
const counts = (rows) => ({
  total: rows.filter((r) => r.branch).length, associations: rows.length, withoutBranch: rows.filter((r) => !r.branch).length,
  integrated: rows.filter((r) => r.integration.status === "integrated").length,
  notIntegrated: rows.filter((r) => r.integration.status === "not_integrated").length,
  unknown: rows.filter((r) => r.branch && r.integration.status === "unknown").length,
});
const epic = (id, epicKey, name, branch, head, tickets, integration, extra = {}) => ({
  ...t(id, name, branch, head, "main", integration), epicKey, defaultComparison: { branch: "main", integration },
  tickets, ticketCounts: counts(tickets), ...extra,
});
const epics = [
  epic("e2", "LED-E2", "Refunds with approval", E2, 11, e2Tickets, pending(2), { pullRequests: [pr] }),
  epic("e1", "LED-E1", "Customer portal", E1, 21, e1Tickets, pending(2)),
  epic("e3", "LED-E3", "Xero two-way sync", E3, 3, [], integrated(0)),
];
const rows = [...epics, ...epics.flatMap((e) => e.tickets)].filter((r) => r.branch);
const heads = [{ rowId: "default", branch: "main", sha: sha(3), refState: "present", history: { complete: true, errors: [] } },
  ...rows.map((r) => ({ rowId: r.id, branch: r.branch, sha: r.headSha, refState: r.refState, history: { complete: true, errors: [] } }))];
const scopes = [{ id: "pending", rowIds: ["default", ...rows.map((r) => r.id)] },
  ...epics.map((e) => ({ id: e.id, rowIds: [e.id, ...e.tickets.filter((x) => x.branch).map((x) => x.id)] }))];

export const GIT_FIXTURE = {
  canManageCode: true, repository: "northwind/ledgerly", correlationId: "marketing-fixture",
  defaultBranch: { branch: "main", protected: true },
  epics, other: [], pullRequests: [pr], graph: { nodes, heads, scopes },
  totals: { epics: counts(epics), tickets: counts(epics.flatMap((e) => e.tickets)), other: { total: 0, integrated: 0, notIntegrated: 0, unknown: 0 } },
  completeness: { complete: true, branches: true, comparisons: true, pullRequests: true, errors: [] },
};
