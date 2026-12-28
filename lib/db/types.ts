/**
 * Hand-maintained row types for the Cloudflare D1 database.
 *
 * Mirrors `migrations/0001_init.sql`. D1 stores booleans as 0/1; the query
 * helpers in `lib/portal/server.ts` and `lib/db/service-catalog.ts` convert
 * them back to booleans.
 */

export type ServiceCatalogRow = {
  id: string;
  slug: string;
  name: string;
  category: 'package' | 'service';
  amount_cents: number;
  currency: 'usd';
  billing_interval: 'one_time' | 'month' | 'year';
  price_qualifier: 'Starting at' | 'Flat';
  line: 'starter' | 'websites' | 'systems' | 'ai' | 'presence' | 'care' | null;
  scope_note: string;
  sort_order: number;
  source_ref: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

// Client portal tables (migrations/0001_init.sql).

export type PortalTier = 'standard' | 'premium';
export type PortalProjectStatus =
  | 'discovery'
  | 'design'
  | 'build'
  | 'review'
  | 'live'
  | 'care';
export type PortalUpdateKind = 'update' | 'milestone' | 'launch' | 'note';
export type PortalPriority = 'low' | 'normal' | 'high' | 'urgent';
export type PortalRequestStatus =
  | 'submitted'
  | 'in_review'
  | 'scheduled'
  | 'in_progress'
  | 'done'
  | 'declined';

export type PortalClientRow = {
  id: string;
  tenant_id: 'fee-the-developer';
  email: string;
  display_name: string;
  company: string | null;
  tier: PortalTier;
  clerk_user_id: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type PortalProjectRow = {
  id: string;
  client_id: string;
  name: string;
  site_url: string | null;
  status: PortalProjectStatus;
  summary: string | null;
  next_milestone: string | null;
  next_milestone_due: string | null;
  /** Cloudflare Web Analytics site tag (migrations/0004_portal_site_links.sql). */
  analytics_site_tag?: string | null;
  /** The client's Google Drive folder link (migrations/0004). */
  drive_folder_url?: string | null;
  created_at: string;
  updated_at: string;
};

export type PortalUpdateRow = {
  id: string;
  project_id: string;
  kind: PortalUpdateKind;
  title: string;
  body: string;
  created_at: string;
};

export type PortalChangeRequestRow = {
  id: string;
  submission_id: string;
  project_id: string;
  client_id: string;
  title: string;
  details: string;
  page_url: string | null;
  priority: PortalPriority;
  status: PortalRequestStatus;
  studio_note: string | null;
  created_by_clerk_user_id: string;
  created_at: string;
  updated_at: string;
};

export type PortalFileRow = {
  id: string;
  project_id: string;
  client_id: string;
  change_request_id: string | null;
  storage_path: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  note: string | null;
  uploaded_by: 'client' | 'studio';
  created_at: string;
};

// Client messages (migrations/0003_portal_messages.sql).

export type PortalMessageAuthor = 'client' | 'studio';

export type PortalMessageRow = {
  id: string;
  submission_id: string;
  client_id: string;
  project_id: string | null;
  author: PortalMessageAuthor;
  author_clerk_user_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

// Intakes from /start (migrations/0001_init.sql) and the Drive sync ledger
// (migrations/0005_drive_sync.sql).

export type ProjectIntakeStatus =
  | 'received'
  | 'acknowledged'
  | 'qualified'
  | 'scheduled'
  | 'closed'
  | 'spam';

export type ProjectIntakeRow = {
  id: string;
  submission_id: string | null;
  source: string;
  status: ProjectIntakeStatus;
  name: string;
  email: string;
  company: string | null;
  service: string;
  budget_range: string | null;
  timeline: string | null;
  goals: string;
  created_at: string;
  updated_at: string;
};

export type DriveSyncKind = 'intake' | 'request' | 'message' | 'file';
export type DriveSyncStatus = 'synced' | 'failed' | 'skipped';

export type DriveSyncRow = {
  id: string;
  kind: DriveSyncKind;
  ref_id: string;
  client_id: string | null;
  project_id: string | null;
  status: DriveSyncStatus;
  drive_file_id: string | null;
  attempts: number;
  last_error: string | null;
  created_at: string;
  synced_at: string | null;
};

// Services a client has (migrations/0006_client_services.sql).

export type PortalServiceStatus = 'setup' | 'active' | 'paused' | 'ended';

export type PortalClientServiceRow = {
  id: string;
  submission_id: string;
  client_id: string;
  /** A pricing-catalog slug, or an MCP key from lib/portal/services.ts. */
  service_key: string;
  /** The name when it was added, used if the service leaves the price list. */
  service_name: string;
  title: string | null;
  status: PortalServiceStatus;
  link_url: string | null;
  /** One feature per line. */
  features: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
};

// Monthly plans (migrations/0007_portal_billing.sql).

export type PortalBillingCustomerRow = {
  stripe_customer_id: string;
  client_id: string | null;
  clerk_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PortalSubscriptionItemRow = {
  stripe_item_id: string;
  stripe_subscription_id: string;
  stripe_customer_id: string;
  /** From the Stripe price or product tag; null when it carries none. */
  service_key: string | null;
  /** Picked in admin when `service_key` is null. */
  studio_service_key: string | null;
  service_name: string;
  /** Stripe's subscription status, as is. */
  status: string;
  paid_once: number;
  collection_paused: number;
  amount_cents: number | null;
  currency: string;
  billing_interval: string;
  interval_count: number;
  discounted: number;
  current_period_end: string | null;
  ends_at: string | null;
  /** The plugin an upkeep covers. */
  client_service_id: string | null;
  /** 1 when the plugin was picked in admin. */
  studio_linked: number;
  read_at: number;
  created_at: string;
};

export type PortalDirectBillingRow = {
  id: string;
  client_id: string;
  service_key: string;
  started_at: string;
  ended_at: string | null;
};

export type PortalBillingNoticeRow = {
  id: string;
  kind: string;
  stripe_subscription_id: string | null;
  created_at: string;
  handled_at: string | null;
};

// Boxes that differ per client and the payment meter
// (migrations/0008_client_boxes.sql).

/** A row means the box is on for that client. */
export type PortalClientBoxRow = {
  client_id: string;
  /** A box id from lib/portal/balance.ts (CLIENT_BOXES). */
  box: string;
  created_at: string;
};

export type PortalClientBalanceRow = {
  client_id: string;
  /** The plan name on the client's badge, such as Lifetime. */
  plan_label: string | null;
  total_cents: number;
  minimum_cents: number;
  /** The first scheduled payment, YYYY-MM-DD. */
  first_due: string;
  interval_days: number;
  created_at: string;
  updated_at: string;
};

export type PortalClientPaymentRow = {
  id: string;
  submission_id: string;
  client_id: string;
  amount_cents: number;
  /** The day it was paid, YYYY-MM-DD. */
  paid_on: string;
  note: string | null;
  /** Set by "Remove" in admin. The row is kept and no longer counts. */
  voided_at: string | null;
  created_at: string;
};

// Links and tasks for one client (migrations/0009_client_links_tasks.sql).

export type PortalClientLinkRow = {
  id: string;
  submission_id: string;
  client_id: string;
  /** A link kind from lib/portal/connections.ts (LINK_KINDS). */
  kind: string;
  /** The name on the button. Null uses the kind's name. */
  label: string | null;
  url: string;
  /** Set by "Remove" in admin. The row is kept and no longer shows. */
  removed_at: string | null;
  created_at: string;
};

export type PortalClientTaskRow = {
  id: string;
  submission_id: string;
  client_id: string;
  /** A topic from lib/portal/connections.ts (TASK_TOPICS). */
  topic: string;
  /** The ready-made task it came from (WORKSPACE_TASKS), if any. */
  preset: string | null;
  title: string;
  details: string | null;
  link_url: string | null;
  done_at: string | null;
  done_by: 'client' | 'studio' | null;
  /** Set by "Remove" in admin. The row is kept and no longer shows. */
  removed_at: string | null;
  created_at: string;
};

// The site editor and the AI apps a client uses
// (migrations/0010_client_site_editor.sql).

export type PortalClientAppRow = {
  client_id: string;
  /** An app id from lib/portal/site-editor.ts (AI_APPS). */
  app: string;
  created_at: string;
};

export type PortalClientSiteRow = {
  client_id: string;
  /** owner/name on GitHub. */
  repo: string;
  /** The branch the site is published from. */
  branch: string;
  /** The stylesheet whose color values may change. */
  colors_path: string;
  /** The folder whose pictures may be replaced. */
  images_path: string;
  site_url: string;
  /** Where the pictures folder shows on the live site, such as /images. */
  images_web_path: string;
  /** Who publishes a draft: the client, or the studio after a look. */
  publish_mode: 'client' | 'studio';
  /** 1 when the site deploys by itself after a merge. */
  auto_deploy: number;
  created_at: string;
  updated_at: string;
};

export type PortalSiteChangeRow = {
  id: string;
  submission_id: string;
  client_id: string;
  repo: string;
  branch: string;
  /** The draft's branch, portal/<id>. */
  head_ref: string;
  base_sha: string;
  /** The draft's one commit. Publishing merges this commit and no other. */
  head_sha: string;
  pr_number: number;
  /** JSON, read with parseSummary in lib/portal/site-editor.ts. */
  summary: string;
  status: 'open' | 'waiting' | 'published' | 'discarded' | 'declined';
  merged_sha: string | null;
  decided_by: 'client' | 'studio' | null;
  decided_at: string | null;
  created_at: string;
};
