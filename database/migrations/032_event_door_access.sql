\set ON_ERROR_STOP on

BEGIN;

-- Each meeting chooses whether any active employee card ('any', default) or only
-- the meeting's organizer/attendees ('invited') may unlock the kiosk door while
-- the meeting is running. Master cards always unlock the door.
ALTER TABLE tbl_events
  ADD COLUMN IF NOT EXISTS door_access text NOT NULL DEFAULT 'any';

ALTER TABLE tbl_events
  DROP CONSTRAINT IF EXISTS tbl_events_door_access_check;

ALTER TABLE tbl_events
  ADD CONSTRAINT tbl_events_door_access_check
    CHECK (door_access IN ('any', 'invited'));

COMMIT;
