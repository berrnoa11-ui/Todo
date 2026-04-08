// ================================================================
//  Supabase configuration — fill in your project credentials
//  Dashboard: https://app.supabase.com → Settings → API
// ================================================================
//
// SETUP (one-time, ~2 minutes):
//
// 1. Create a free project at https://app.supabase.com
//
// 2. Open the SQL Editor and run:
//
//    create table todos (
//      id         bigint generated always as identity primary key,
//      text       text        not null,
//      completed  boolean     not null default false,
//      created_at timestamptz not null default now()
//    );
//
//    alter table todos enable row level security;
//
//    create policy "public access"
//      on todos for all
//      using (true)
//      with check (true);
//
//    alter publication supabase_realtime add table todos;
//
// 3. Paste your credentials below, then redeploy.
//
// ================================================================

const SUPABASE_URL      = '';  // e.g. https://abcdefgh.supabase.co
const SUPABASE_ANON_KEY = '';  // eyJhbGci...
