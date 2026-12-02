/**
 * Demo data for the marketing screenshots: a finance product ("Ledgerly") with a PRD,
 * a technical analysis with key flows, three epics and their tickets in mixed states.
 *
 * Writes straight into a scratch SQLite database (never a real one):
 *   bun run scripts/marketing-shots/seed.ts <db-path> <project-uuid> <owner-user-id>
 * See scripts/marketing-shots/README.md for the whole capture flow.
 */
import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";

const [dbPath, projectRowId, ownerId] = process.argv.slice(2);
if (!dbPath || !projectRowId || !ownerId) throw new Error("usage: seed.ts <db-path> <project-row-id> <owner-user-id>");
if (!/\/(tmp|private|var)\//.test(dbPath) && !dbPath.includes("scratch")) throw new Error("Refusing: seed only a scratch database");
const db = new Database(dbPath);
const now = Math.floor(Date.now() / 1000);

const PRD = `# Customer portal and refunds

## Problem
Finance teams at Ledgerly's customers answer the same questions all day: "has invoice 1042 been paid?", "can you resend it?", "where is my refund?". Each one is an email, a search in the ledger and a reply. Refunds are issued by hand in the card processor and recorded in Ledgerly afterwards, so the two drift apart.

## Goal
Let a customer see and pay their own invoices, and let a finance user refund a payment in two clicks, with the ledger, the card processor and Xero always agreeing.

## Who it is for
- **Finance managers** who approve refunds and want an audit trail.
- **AP clerks** who answer customer questions today.
- **Customers** of our customers, who want their invoices without asking.

## What we will build, in plain language
1. A customer portal: sign in with a magic link, see every invoice with its status, download PDFs, pay by card.
2. A refund drawer on the invoices page: full or partial, a reason the customer sees, and an approval step above $1,000.
3. Two-way Xero sync for payments and refunds, so the books match without re-keying.

## Acceptance criteria
- A customer can sign in with a magic link and sees only their own company's invoices.
- Paying an invoice marks it paid in Ledgerly and in Xero within one minute.
- A refund above $1,000 cannot be sent until a finance manager approves it.
- Every refund shows who issued it, who approved it, the amount and the reason.
- A failed card refund leaves the invoice unchanged and says why.

## Out of scope
Multi-currency refunds, ACH payouts, and customer-initiated refund requests.
`;

const TECH = `# Technical analysis: Refunds

## What we are building
A refund drawer on the invoices page that issues full or partial card refunds through Stripe, records them in the ledger as credit notes, and syncs them to Xero. Refunds over $1,000 wait for a finance manager's approval.

## How we will build it, in plain language
1. **RefundRequest** is a new table: invoice, amount, reason, requested by, approved by, status (draft, awaiting approval, sent, failed).
2. The drawer posts to \`POST /api/invoices/:id/refunds\`. Under the approval limit it sends at once; over it, the request waits and the approver gets a notification.
3. Sending calls Stripe with an idempotency key of the request id, so a retry never refunds twice.
4. Stripe's \`charge.refunded\` webhook is the source of truth: it writes the credit note and queues the Xero sync.
5. The Xero worker retries with backoff and marks the request \`synced\` only when Xero confirms.

## Key decisions
- **Webhook as truth, not the API response.** The API call can time out after Stripe has refunded; the webhook always arrives.
- **Credit notes, not negative invoices.** Matches how Xero and auditors expect refunds to appear.
- **Approval limit per organisation**, default $1,000, set by an admin.

## Key flows
\`\`\`mermaid
sequenceDiagram
  actor Clerk
  participant App as Ledgerly
  participant Stripe
  participant Xero
  Clerk->>App: Refund INV-1042, $2,400, "Duplicate charge"
  App->>App: Over $1,000: wait for approval
  App-->>Clerk: Sent to Priya for approval
  App->>Stripe: Create refund (idempotency key = request id)
  Stripe-->>App: charge.refunded webhook
  App->>App: Write credit note CN-311
  App->>Xero: Push credit note
  Xero-->>App: Confirmed
  App-->>Clerk: Refund sent and synced
\`\`\`

## Failure paths
- Stripe declines: the request is marked failed with Stripe's reason; the invoice is untouched.
- Xero is down: the credit note stays queued and the invoice shows "Sync pending".
`;

const DESIGN = `# Design language

- **Type**: Inter, 14px body, 600 for headings.
- **Colour**: teal 700 for primary actions, slate for text, amber for "due", green for "paid".
- **Drawers** slide in from the right at 420px and never cover the table's first column.
- **Money** always shows currency and two decimals; negative amounts in parentheses.
`;

type Doc = [name: string, type: string, content: string, epic?: string];
type Ticket = [key: string, epic: string, name: string, status: string, priority: string, criteria: string[]];

const EPICS: Array<[key: string, name: string, goal: string, status: string]> = [
  ["LED-E1", "Customer portal", "Customers see, download and pay their own invoices.", "building"],
  ["LED-E2", "Refunds with approval", "Full and partial refunds in two clicks, approved above $1,000.", "in_review"],
  ["LED-E3", "Xero two-way sync", "Payments and refunds reach Xero without re-keying.", "draft"],
];

const TICKETS: Ticket[] = [
  ["LED-1", "LED-E1", "Magic-link sign-in for customer contacts", "done", "High", ["A contact receives a sign-in link valid for 15 minutes", "Links are single use"]],
  ["LED-2", "LED-E1", "Invoice list scoped to the signed-in company", "done", "High", ["A customer never sees another company's invoices"]],
  ["LED-3", "LED-E1", "Invoice detail with PDF download", "review", "Medium", ["The PDF matches the invoice shown"]],
  ["LED-4", "LED-E1", "Pay an invoice by card with Stripe Checkout", "in_progress", "High", ["Paid invoices show as paid within a minute"]],
  ["LED-5", "LED-E1", "Portal branding: logo and colours per organisation", "open", "Low", ["The portal uses the organisation's logo"]],
  ["LED-6", "LED-E2", "RefundRequest model, API and approval states", "done", "High", ["A refund over the limit waits for approval"]],
  ["LED-7", "LED-E2", "Refund drawer on the invoices page", "done", "High", ["Full and partial amounts", "The reason is required"]],
  ["LED-8", "LED-E2", "Approver notification and one-click approve", "review", "Medium", ["The approver can approve from the email"]],
  ["LED-9", "LED-E2", "Stripe refund with idempotency and webhook credit note", "review", "High", ["A retried request never refunds twice"]],
  ["LED-10", "LED-E2", "Refund audit trail on the invoice", "in_progress", "Medium", ["Shows who issued, who approved, amount and reason"]],
  ["LED-11", "LED-E3", "Xero OAuth connection in settings", "open", "High", ["An admin can connect and disconnect Xero"]],
  ["LED-12", "LED-E3", "Push payments to Xero with retry and backoff", "open", "High", ["A payment reaches Xero within a minute when Xero is up"]],
  ["LED-13", "LED-E3", "Push refunds to Xero as credit notes", "open", "Medium", ["A refund appears in Xero as a credit note"]],
  ["LED-14", "LED-E3", "Sync status badge and manual retry", "open", "Low", ["A failed sync shows Sync pending with a Retry button"]],
];

db.run("BEGIN");
const epicIds: Record<string, string> = {};
for (const [key, name, goal, status] of EPICS) {
  const id = randomUUID(); epicIds[key] = id;
  db.run(`INSERT INTO epic (id, project_id, epic_key, name, goal, status, branch, base_branch, created_by_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [id, projectRowId, key, name, goal, status, `epic/${key.toLowerCase()}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, "main", ownerId, now, now]);
}
const docs: Doc[] = [
  ["Customer portal and refunds: requirements", "prd", PRD],
  ["Refunds: technical analysis", "tech_analysis", TECH, "LED-E2"],
  ["Design language", "design_language", DESIGN],
];
for (const [name, type, content, epic] of docs) {
  db.run(`INSERT INTO project_file (id, project_id, epic_id, name, file_type, content, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,1,?,?)`,
    [randomUUID(), projectRowId, epic ? epicIds[epic] : "", name, type, content, now, now]);
}
let order = 0;
for (const [key, epic, name, status, priority, criteria] of TICKETS) {
  db.run(`INSERT INTO project_ticket (id, project_id, ticket_key, epic_id, name, status, description, priority, role, acceptance_criteria, execution_order, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [randomUUID(), projectRowId, key, epicIds[epic], name, status, `${name}. Part of ${EPICS.find(e => e[0] === epic)![1]}.`, priority, "agent", JSON.stringify(criteria), order++, now - (14 - order) * 3600, now]);
}
db.run("UPDATE project SET ticket_counter = ?, epic_counter = ? WHERE id = ?", [TICKETS.length, EPICS.length, projectRowId]);
// Put each ticket in the board column that matches its status (the project's stages exist once
// the project is created in the app). The not-yet-started tickets of the epic being built go in Todo.
const STAGE_FOR: Record<string, string> = { open: "Backlog", in_progress: "In Progress", review: "In Review", done: "Done" };
for (const [key, epic, , status] of TICKETS) {
  const stage = status === "open" && epic === "LED-E1" ? "Todo" : STAGE_FOR[status];
  db.run(`UPDATE project_ticket SET stage_id = (SELECT id FROM ticket_stage WHERE project_id = ? AND name = ?) WHERE project_id = ? AND ticket_key = ?`, [projectRowId, stage, projectRowId, key]);
}
db.run("COMMIT");
console.log(`seeded ${EPICS.length} epics, ${docs.length} docs, ${TICKETS.length} tickets`);

// A planning conversation, so chat screenshots show the agent at work beside the panel.
const PUBLIC_ID = (db.query("SELECT project_id FROM project WHERE id = ?").get(projectRowId) as { project_id: string }).project_id;
const convId = randomUUID();
const MESSAGES: Array<[role: string, content: string]> = [
  ["user", "Customers keep emailing us for invoice copies, and refunds are done by hand in Stripe. Can we plan a customer portal and proper refunds?"],
  ["assistant", `I read the invoices module, the Stripe integration and the Xero client, and wrote it up.

**Requirements** are in *Customer portal and refunds: requirements*: who it's for, what done means, and five acceptance criteria your team can check.

**Three epics**, 14 tickets:
- **LED-E1 Customer portal** (5): magic-link sign-in, invoice list scoped to the company, PDFs, card payments, branding.
- **LED-E2 Refunds with approval** (5): the refund drawer, approval above $1,000, Stripe with idempotency, audit trail.
- **LED-E3 Xero two-way sync** (4): payments and refunds as credit notes, with retry.

One decision for you: the **$1,000 approval limit**. Keep it, or make it per organisation?`],
  ["user", "Per organisation, default $1,000. Build the portal and refunds first."],
  ["assistant", `Done. The limit is per organisation in the technical analysis, and the key flow now shows the approval step.

**LED-E1** and **LED-E2** are building on their own branches. LED-6 and LED-7 are finished and passed QA: the refund tests failed before the change and pass after it. LED-8 and LED-9 are ready for your review in the Preview tab.`],
];
MESSAGES.forEach(([role, content], i) => {
  db.run(`INSERT INTO message (id, conversation_id, role, author_id, content, created_at, last_updated) VALUES (?,?,?,?,?,?,?)`,
    [randomUUID(), convId, role, role === "user" ? ownerId : null, content, now - 600 + i * 120, now - 600 + i * 120]);
});
db.run(`INSERT INTO conversation (id, user_id, title, project_id, created_at, updated_at) VALUES (?,?,?,?,?,?)`,
  [convId, ownerId, "Customer portal and refunds", PUBLIC_ID, now - 600, now]);
console.log(`conversation ${convId}`);

// An execution trail on LED-7, so the ticket's Actions tab shows a build as it happened.
const led7 = (db.query("SELECT id FROM project_ticket WHERE project_id = ? AND ticket_key = 'LED-7'").get(projectRowId) as { id: string }).id;
const TRAIL: Array<[type: string, command: string, output?: string]> = [
  ["agent_progress", "Starting **LED-7** on `feature/led-7` from `epic/led-e2-refunds-with-approval`. I'll follow the refund flow in the technical analysis and the drawer rules in the design language."],
  ["command", "Reading docs/refunds-technical-analysis.md"],
  ["command", "Reading src/app/invoices/page.tsx"],
  ["command", "Reading src/components/ui/Drawer.tsx"],
  ["command", "Creating src/components/refunds/RefundDrawer.tsx", "Created RefundDrawer.tsx (184 lines)"],
  ["command", "Creating src/components/refunds/AmountChoice.tsx", "Created AmountChoice.tsx (62 lines)"],
  ["command", "Editing src/app/invoices/page.tsx", "Added a Refund action to paid invoices; opens the drawer"],
  ["command", "Writing tests/refunds/refund-drawer.test.tsx", "Wrote 9 tests"],
  ["command", "Running bun test tests/refunds", "bun test v1.2.23\n\ntests/refunds/refund-drawer.test.tsx:\n✓ full refund pre-fills the invoice total\n✓ partial refund rejects more than the amount paid\n✓ reason is required before Review refund\n✓ over $1,000 shows Send for approval\n✓ under the limit shows Send refund\n✓ failed Stripe call keeps the invoice unchanged\n✓ drawer never covers the invoice column\n✓ amounts show currency and two decimals\n✓ Escape closes without sending\n\n 9 pass\n 0 fail\n 27 expect() calls\nRan 9 tests across 1 file. [412.00ms]"],
  ["command", "Running bun run typecheck", "tsc --noEmit\nNo errors"],
  ["command", "Committing Refund drawer: full and partial amounts, required reason, approval above the limit", "[feature/led-7 8c41f2a] 5 files changed, 391 insertions(+), 6 deletions(-)"],
  ["command", "Pushed feature/led-7"],
  ["ai_response", "**LED-7 is built.** The refund drawer opens from any paid invoice.\n\n- Full or partial amount, with partial capped at what was paid\n- A reason the customer sees, required before review\n- Above the organisation's limit it becomes **Send for approval**\n\nBoth acceptance criteria pass, and QA confirmed the 9 new tests fail on `main` and pass on this branch."],
];
TRAIL.forEach(([type, command, output], i) => {
  db.run(`INSERT INTO ticket_log (id, ticket_id, log_type, command, output, exit_code, created_at) VALUES (?,?,?,?,?,?,?)`,
    [randomUUID(), led7, type, command, output ?? null, type === "command" ? 0 : null, now - 900 + i * 40]);
});
console.log(`trail on LED-7: ${TRAIL.length} rows`);
