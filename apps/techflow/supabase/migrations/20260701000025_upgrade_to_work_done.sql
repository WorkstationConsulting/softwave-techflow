-- "UPGRADE TO" was already fully built client-side (Work Done option,
-- Replacement App Type relabeling to "Upgrade To" with the 100 APP option
-- removed, badge rendering) but silently failed to save on every attempt --
-- the work_done CHECK constraint never included it, so Postgres rejected
-- the write every time.
ALTER TABLE service_requests DROP CONSTRAINT service_requests_work_done_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_work_done_check
  CHECK (work_done = ANY (ARRAY[
    'REFURB','REPAIR','REPAIR-REFURB','REPAIR-REPLACEMENT','REPAIR-SENT TO MTS',
    'SCRAP','RETURN TO STOCK','NEW APP','BAD CHIP','REPLACEMENT',
    'REPLACEMENT FOR APP NOT HERE','CHECKED/CLEANED','UPGRADE TO'
  ]));
