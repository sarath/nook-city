-- Snap pipeline fix (found by scripts/e2e/snap.mjs). Idempotent.
--
-- The analyze-snap Edge Function reads gems + city_blitzes over PostgREST with the
-- service_role key to re-derive gem density, First Discovery, the re-snap target and
-- the live City Blitz. On this project service_role had no SELECT on the game tables
-- ("permission denied for table gems", HTTP 403), so every call silently fell back to
-- trusting the client's nearbyGemCount / isFirstDiscovery / blitzMultiplier /
-- target status (serverChecked=false). Restore the standard Supabase grants.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;

notify pgrst, 'reload schema';
