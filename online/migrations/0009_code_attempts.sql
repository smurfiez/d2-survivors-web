-- Codes by attempt (HOR-7484): each code request answers an attempt id, and a code is checked only with an attempt of
-- its own (emailCode.ts). With one code an address, a stranger's five wrong tries killed the code its player had just
-- been sent, again and again, with no Turnstile on the check; a new request replaced it too. Now a stranger's guesses
-- can't reach another's attempt, and a try is spent as the code is read, so guesses sent at once get five at most.
--
-- Safe under the Worker before it: its INSERT OR REPLACE by address writes the attempt '' (the default), and the codes
-- waiting now are kept as the attempt '' of their address, which a check without an attempt reads.
CREATE TABLE codes_new (
  address TEXT NOT NULL,
  attempt TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  expires INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (address, attempt)
);
INSERT INTO codes_new (address, attempt, code, expires, tries) SELECT address, '', code, expires, tries FROM codes;
DROP TABLE codes;
ALTER TABLE codes_new RENAME TO codes;
CREATE INDEX codes_expires ON codes (expires);
