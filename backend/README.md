# SensiStore backend notes

The production API is hosted by the TanStack Start server in `Frontend/src/routes`; Neon provides Postgres, private Object Storage, Realtime, and the scheduled order-expiry function. This folder contains a reference schema, not a separately deployed API service.

See [`../PROJECT_HANDOFF.md`](../PROJECT_HANDOFF.md) for the current architecture, customer/admin flows, environment variable names, local commands, deployment process, and security notes.

`schema.sql` documents the database tables. Runtime code in `Frontend/src/server/orders.ts` also ensures and migrates the schema. Do not run destructive database changes or reset production data while using the reference schema.
