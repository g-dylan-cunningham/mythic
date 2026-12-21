-- The offline account-maintenance tool needs only IDs/roles to check a reviewed
-- list of existing Auth users. No profile editing, contact data or public access.
grant select (id,role) on public.profiles to service_role;
