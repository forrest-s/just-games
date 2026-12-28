-- The name other players see, so that nobody's email address is ever shown. Empty until chosen.
alter table players add column name text check (length(name) between 2 and 20);

-- Two players can't have the same name, even with different capitals.
create unique index players_name on players (lower(name));
