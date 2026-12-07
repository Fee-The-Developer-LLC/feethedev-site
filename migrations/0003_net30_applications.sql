-- Net 30 account applications for Fee The Developer LLC (software and Hive services).
-- Rows hold a business DUNS and/or EIN, so this table is reachable only from the
-- site's Worker through the DB binding. Never log or return duns/ein in a response.
-- Apply with the "D1 migrations" workflow before merging (see CLOUDFLARE_DEPLOYMENT.md).

create table if not exists net30_applications (
  id text primary key,
  reference text not null unique,
  submission_id text not null unique,
  tenant_id text not null default 'fee-the-developer' check (tenant_id = 'fee-the-developer'),
  status text not null default 'received'
    check (status in ('received', 'in_review', 'needs_info', 'approved', 'declined', 'withdrawn')),
  business_name text not null check (length(business_name) between 1 and 200),
  trade_name text check (trade_name is null or length(trade_name) <= 200),
  business_type text not null check (length(business_type) between 1 and 60),
  services text not null check (services in ('software', 'hive', 'both')),
  duns text check (duns is null or (length(duns) = 9 and duns not glob '*[^0-9]*')),
  ein text check (ein is null or (length(ein) = 9 and ein not glob '*[^0-9]*')),
  contact_name text not null check (length(contact_name) between 1 and 200),
  contact_role text check (contact_role is null or length(contact_role) <= 200),
  contact_email text not null check (length(contact_email) between 3 and 320),
  contact_phone text check (contact_phone is null or length(contact_phone) <= 40),
  document_key text,
  document_name text check (document_name is null or length(document_name) <= 200),
  document_type text check (document_type is null or document_type in ('application/pdf', 'image/png', 'image/jpeg')),
  decision_due_at text not null,
  decided_at text,
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  check (duns is not null or ein is not null)
);
create index if not exists net30_applications_status_due_idx on net30_applications (status, decision_due_at);
create index if not exists net30_applications_created_at_idx on net30_applications (created_at desc);
