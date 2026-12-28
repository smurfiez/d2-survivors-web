-- The account's state and beta admission versioned (HOR-7592): every change to either bumps `auth_v`, in the same UPDATE
-- that makes it, and its account's objects keep the change with the highest version. A sign-in sends the version it
-- read with the account, so one that read "active" before a ban's write never undoes the ban, however the requests'
-- clocks fall. Safe under the Worker before it: it reads every column and writes none of this one.
ALTER TABLE accounts ADD COLUMN auth_v INTEGER NOT NULL DEFAULT 0;
