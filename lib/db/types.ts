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
