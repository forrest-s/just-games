# The database for accounts

- `migrations/` has the tables, access rules and functions. A change goes in a new file, since the old ones have already been run.
- `tests/` checks them, including that one player can't reach another's data.
- `config.jsonc` has settings for running Supabase on your own computer.

The [main README](../README.md#tests) shows how to run the tests, and the [accounts plan](../docs/accounts-plan.md) explains the design. Never put a secret key or database password in this folder.
