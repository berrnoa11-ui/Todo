// ================================================================
//  Turso (cloud SQLite) configuration
//  Dashboard: https://app.turso.tech
// ================================================================
//
// SETUP (one-time, ~2 minutes):
//
// 1. Sign up free at https://app.turso.tech
//
// 2. Install the Turso CLI and create a database:
//      turso db create my-todos
//
// 3. Get your database URL:
//      turso db show my-todos --url
//
// 4. Create an auth token:
//      turso db tokens create my-todos
//
// 5. Paste both values below, then redeploy.
//
//    The app will auto-create the todos table on first load.
//
// ================================================================

const TURSO_URL        = '';  // https://my-todos-<org>.turso.io
const TURSO_AUTH_TOKEN = '';  // eyJhbGci...
