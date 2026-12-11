-- Client site hub: per-project analytics and shared Drive folder.
--
-- analytics_site_tag  the Cloudflare Web Analytics site tag (32 hex chars) for
--                     the client's website. The portal reads that site's last
--                     30 days of visits through the GraphQL Analytics API when
--                     the PORTAL_ANALYTICS_API_TOKEN Worker secret is set.
-- drive_folder_url    link to the client's own Google Drive folder. The portal
--                     only links to it: Google's sharing decides who can open
--                     it, and nothing here reads or changes Drive.
--
-- Both are set by the studio in /dashboard/admin and shown only to the client
-- that owns the project. Same conventions as 0001_init.sql.
-- Apply with: npm run db:migrate:remote (or the "D1 migrations" workflow).

alter table portal_projects add column analytics_site_tag text
  check (analytics_site_tag is null or length(analytics_site_tag) = 32);

alter table portal_projects add column drive_folder_url text
  check (
    drive_folder_url is null
    or (drive_folder_url like 'https://drive.google.com/drive/folders/%'
        and length(drive_folder_url) <= 300)
  );
