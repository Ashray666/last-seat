-- One show an evening. Races get a show of their own, without a day.
CREATE TABLE IF NOT EXISTS shows (
    id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    day date UNIQUE
);

-- A seat that nobody wants has no row. The primary key is the whole idea of this project:
-- PostgreSQL refuses a second row for the same seat in the same show, whatever the code above it does.
CREATE TABLE IF NOT EXISTS tickets (
    show_id    bigint      NOT NULL REFERENCES shows ON DELETE CASCADE,
    seat       text        NOT NULL,
    buyer      uuid        NOT NULL,
    status     text        NOT NULL CHECK (status IN ('held', 'sold')),
    held_until timestamptz NOT NULL,
    reference  text,
    PRIMARY KEY (show_id, seat),
    CHECK ((status = 'sold') = (reference IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS tickets_of_a_buyer ON tickets (show_id, buyer);

-- For the race without the rule: the same thing, but nothing stops a seat from being sold twice.
CREATE TABLE IF NOT EXISTS unruled_tickets (
    race  uuid NOT NULL,
    seat  text NOT NULL,
    buyer uuid NOT NULL
);

CREATE TABLE IF NOT EXISTS races (
    id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rule   boolean     NOT NULL,
    buyers int         NOT NULL,
    sold   int         NOT NULL,
    ms     real        NOT NULL,
    ran_at timestamptz NOT NULL DEFAULT now()
);
