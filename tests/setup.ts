// Vitest global setup.
//
// Some modules construct a Postgres client / LangGraph PostgresSaver at
// import time (e.g. a compiled graph module does
// `.compile({ checkpointer: getCheckpointer() })` at top level, and the
// bot transitively imports a graph). Constructing a `pg.Pool` or a
// `PostgresSaver` does NOT open a connection — it only validates that a
// connection string exists. So a dummy DATABASE_URL lets those imports
// succeed without a live database. No unit test issues a real query.
process.env.DATABASE_URL ??=
  "postgresql://test:test@localhost:5432/ilm_ai_test";
