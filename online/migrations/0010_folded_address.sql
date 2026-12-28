-- An account's address folded as the deny list reads it (HOR-7484, addresses.ts foldAddress: its +tag dropped, Gmail's
-- dots too), as its HMAC under ADDRESS_KEY: an account banned, or marked for a ban wave, that deletes itself leaves it
-- on the deny list beside its address's, so `name+1@gmail.com` makes no new account for `name@gmail.com`. Null for an
-- account made before it, or by Google or Discord with no address. Safe under the Worker before it: it never reads it.
ALTER TABLE accounts ADD COLUMN folded TEXT;
