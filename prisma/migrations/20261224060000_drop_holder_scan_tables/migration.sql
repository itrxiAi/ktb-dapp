-- Holder ranking no longer scans blocks: balances are read live via balanceOf
-- for the configured watch list, so the scan checkpoint and balance cache tables
-- are obsolete.
DROP TABLE IF EXISTS "token_holder";
DROP TABLE IF EXISTS "schedule_process";
