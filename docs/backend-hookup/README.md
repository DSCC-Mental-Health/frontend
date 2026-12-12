# Backend hookup log

> **Moved.** From change 14 (3 Dec 2026) this log is kept in the
> Documentation repo, at `frontend/backend-hookup-log.md`. This file stops
> at change 13 and is not updated any more.

A running record of every change made while connecting the Steady app
(this repo: Expo + Clerk) to the backend
([DSCC-Mental-Health/backend](https://github.com/DSCC-Mental-Health/backend):
Express + Supabase). Each change to Clerk, Supabase or either repo gets an
entry here when it is made.

Last updated: 3 Dec 2026.

## Where things stand

| Piece | State |
|---|---|
| Decision on sign-in | Made: Clerk stays, Supabase trusts Clerk session tokens |
| Clerk session token carries `role: authenticated` | Done (change 1) |
| Database uses Clerk user ids | Done and tested (change 2) |
| Clerk added as a provider in Supabase | Done by Jovan in the dashboard (change 3). Not yet proven with a real token |
| Clerk tables closed to the public API | Done and checked (change 4) |
| Backend API verifies Clerk tokens | Code written and tested (changes 5 and 6), now on the backend's `main` and running on Render. Render's `CLERK_JWT_KEY` set by Jovan on 30 Nov (a made-up token now gets 401 `INVALID_TOKEN`). Not yet tried with a real sign-in. Both Clerk keys in the local `.env` are valid |
| End-to-end smoke test with a real token | **Passed** (run by Jovan, 14 Nov): Clerk token → API → Supabase |
| Joining a company with a code | Built and tested in pieces (change 8): database, backend routes, app screens. **Not committed, and the screens not yet seen working signed in** |
| App calls the API | Started (changes 7 and 8): API helper; Support, Urgent help and the join screens use the backend. Committed on `feature/api-client`, **not merged into `main`**. Check-ins, journal, tools, milestones and insights still use in-memory data |
| Web version hosted | Preview on Expo Hosting, pointed at the Render backend (change 10). Signed-in use not yet tried |
| Team documentation | Brought up to date with Render, Expo Hosting and Sentry (change 11). **Not committed** |
| Account deletion and password change | Written and backend-tested (change 12). **Not committed. Migration 008 applied to Supabase 3 Dec. Render needs `CLERK_SECRET_KEY`** |
| Frontend docs in the Documentation repo | New `frontend/` space with a copy of this log (change 13). **Not committed** |

The backend's Clerk work is merged into its `main`. In this repo it is on
`feature/api-client`, which is not merged into `main` (and `main` does not
build: see change 10).

The step-by-step plan is on the
[migration board](https://claude.ai/artifact/CGZnfcSPk4uFmibPkb4epA)
(private; share it from its Share menu).

## Reference

| | |
|---|---|
| Supabase project | `DSCC`, ref `txyfgkbfrfccgsdsbxii`, region ap-southeast-1 |
| Clerk application | `app_38vKRYbZ25Wk7NlftJ27DAG7oh4` ("My Application") |
| Clerk instance | Development only: `ins_38vKRXDUrclCviASfSy9hWjlVVc`, domain `hip-mastodon-90.clerk.accounts.dev` |
| Backend repo (local) | `../backend`, branch `main` |
| Backend, hosted | Render: `https://mental-health-app-backend-ecwi.onrender.com` (all routes under `/api`) |
| Web app, hosted | Expo Hosting project `@dscc-mental-health/dscc-mental-health`, id `5488fb99-9b3c-42d9-865a-a7cdadcdfee0`. Preview addresses `https://steady-dscc--<id>.expo.app`; production would be `https://steady-dscc.expo.app` (not deployed) |

No secrets are written in this file. Keys live in each repo's `.env`.

## The decision

**Clerk stays as sign-in. Supabase accepts Clerk session tokens
(third-party auth).** Agreed 14 Nov 2026.

What follows from it:

- A user's id is their Clerk id, such as `user_3IWzYC9y…`. It is text, not a
  `uuid`, and it never appears in Supabase's `auth.users` table.
- In SQL, the caller's id is `public.requesting_user_id()`. Never use
  `auth.uid()`: it casts the id to `uuid` and fails on a Clerk token.
- User-id columns are `text` and do not reference `auth.users`.
- The backend has no sign-up, log-in or log-out routes. The app signs in
  with Clerk and sends its session token as `Authorization: Bearer <token>`
  (the old Supabase-login routes were removed in change 5).

## Change log

### Change 1: Clerk session token gets a `role` claim

- **When:** 14 Nov 2026
- **Where:** Clerk development instance, session token claims
- **How:** Clerk connector, `patch_instance_config`
- **Why:** Supabase reads the token's `role` claim to decide which database
  role a request runs as. Without it, a signed-in user is treated as
  anonymous.

| | `session.claims` |
|---|---|
| Before | `platoon`, `section` |
| After | `platoon`, `section`, `role: "authenticated"` |

Exact value now stored:

```json
{
  "role": "authenticated",
  "platoon": "{{org_membership.public_metadata.platoon}}",
  "section": "{{org_membership.public_metadata.section}}"
}
```

**Watch out:** a patch replaces the whole `claims` object. Sending only
`role` would have deleted `platoon` and `section` (a dry run showed this
before anything was applied). Always send every claim.

**To undo:** send the same patch without `role`.

### Change 2: Database switches to Clerk user ids

- **When:** 14 Nov 2026, 18:10 SGT
- **Where:** Supabase project `DSCC`, schema `public`
- **How:** Supabase connector, `apply_migration`. Recorded in Supabase's
  migration history as `20261114101003 clerk_user_ids`.
- **File:** `db/migrations/005_clerk_user_ids.sql` in the backend repo.
  It is **untracked: not committed yet.**
- **Applied to the main project directly,** not a dev branch, because every
  table holding user rows was empty (0 rows). No data was converted or lost.

What it did, in order:

1. **Replaced `requesting_user_id()`.** It returns the token's `sub` claim as
   text. A version of this function already existed but had no `RETURN`, so
   it would have errored on every call.
2. **Dropped 26 security policies** that compared a user column with
   `auth.uid()`. Postgres won't change the type of a column a policy uses.
3. **Changed 13 user-id columns from `uuid` to `text`** and removed their 12
   links to `auth.users`:

   | Table | Column(s) | Default now |
   |---|---|---|
   | `commanders` | `user_id` | none |
   | `company_commanders` | `user_id` | none |
   | `companies` | `created_by` | `requesting_user_id()` |
   | `company_recruits` | `user_id`, `enrolled_by` | `enrolled_by`: `requesting_user_id()` |
   | `daily_checkins` | `user_id` | `requesting_user_id()` |
   | `handoff_requests` | `user_id` | `requesting_user_id()` |
   | `insight_state` | `user_id` | none |
   | `insights` | `user_id` | none |
   | `journal_entries` | `user_id` | none |
   | `onboarding_preferences` | `user_id` | none |
   | `profiles` | `user_id` | `requesting_user_id()` |
   | `tool_sessions` | `user_id` | `requesting_user_id()` |

   The link from `company_commanders.user_id` to `commanders.user_id` was
   kept (dropped and re-added around the type change).
4. **Rewrote 7 functions** to call `requesting_user_id()` in place of
   `auth.uid()`, with nothing else changed: `my_membership`, `my_company_id`,
   `is_commander`, `is_company_commander`, `insight_stats`,
   `insight_patterns`, `insight_data_through`.
5. **Recreated the 3 insights job functions** with a text user id
   (`p_user_id text`), and re-applied their service-role-only access:
   `claim_insight_generation`, `complete_insight_generation`,
   `fail_insight_generation`.
6. **Recreated the same 26 policies,** comparing with
   `(select public.requesting_user_id())`. Each keeps its name, command and
   role. The 8 on `journal_entries` and `onboarding_preferences` keep the
   role they had (`public`); the other 18 are for `authenticated`.

Supabase's own tokens still pass these rules: their `sub` is a uuid, read
as text.

<details>
<summary>Full SQL of <code>005_clerk_user_ids.sql</code> (the file in the backend repo is the source of truth)</summary>

```sql
-- 005_clerk_user_ids.sql
--
-- Sign-in is Clerk's, and Supabase trusts Clerk session tokens (third-party
-- auth). Clerk user ids look like 'user_2abc…': text, not uuid, and they
-- never appear in auth.users. auth.uid() casts the token's `sub` to uuid, so
-- it fails on a Clerk token. This migration:
--   1. makes requesting_user_id() return the token's `sub` as text
--   2. turns every user-id column into text and drops the links to auth.users
--   3. points every function and policy at requesting_user_id()
-- Supabase's own tokens keep working: their `sub` is a uuid, read as text.
--
-- Applied to the DSCC project on 2026-11-14, when every table holding user
-- rows was empty.
--
-- journal_entries and onboarding_preferences exist in the live database but
-- in no earlier file here, so section 6 is skipped where they don't exist.


-- ---------------------------------------------------------------------
-- 1. Who is calling: the `sub` claim of the request's token, as text.
--    (Replaces an earlier draft of this function that had no RETURN.)
-- ---------------------------------------------------------------------
create or replace function public.requesting_user_id()
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'sub', '');
$$;


-- ---------------------------------------------------------------------
-- 2. Drop the policies that compare a user-id column with auth.uid().
--    Postgres won't change the type of a column a policy uses.
--    They are recreated in section 5.
-- ---------------------------------------------------------------------
drop policy if exists "see own commander row"          on public.commanders;
drop policy if exists "commanders create companies"    on public.companies;
drop policy if exists "see own company assignments"    on public.company_commanders;
drop policy if exists "recruit sees own enrolment"     on public.company_recruits;
drop policy if exists "own checkins: select"           on public.daily_checkins;
drop policy if exists "own checkins: insert"           on public.daily_checkins;
drop policy if exists "own checkins: update"           on public.daily_checkins;
drop policy if exists "own checkins: delete"           on public.daily_checkins;
drop policy if exists "own handoffs: select"           on public.handoff_requests;
drop policy if exists "own handoffs: insert (flag on)" on public.handoff_requests;
drop policy if exists "own handoffs: delete"           on public.handoff_requests;
drop policy if exists "own insights: select"           on public.insights;
drop policy if exists "own profile: select"            on public.profiles;
drop policy if exists "own profile: insert"            on public.profiles;
drop policy if exists "own profile: update"            on public.profiles;
drop policy if exists "own tool sessions: select"      on public.tool_sessions;
drop policy if exists "own tool sessions: insert"      on public.tool_sessions;
drop policy if exists "own tool sessions: delete"      on public.tool_sessions;


-- ---------------------------------------------------------------------
-- 3. User-id columns: uuid -> text, no reference to auth.users,
--    defaults from requesting_user_id().
-- ---------------------------------------------------------------------

-- commanders <- company_commanders (the one link between two of our tables)
alter table public.company_commanders drop constraint company_commanders_user_id_fkey;

alter table public.commanders drop constraint commanders_user_id_fkey;
alter table public.commanders alter column user_id type text using user_id::text;

alter table public.company_commanders alter column user_id type text using user_id::text;
alter table public.company_commanders
  add constraint company_commanders_user_id_fkey
  foreign key (user_id) references public.commanders (user_id) on delete cascade;

-- companies.created_by
alter table public.companies drop constraint companies_created_by_fkey;
alter table public.companies alter column created_by drop default;
alter table public.companies alter column created_by type text using created_by::text;
alter table public.companies alter column created_by set default public.requesting_user_id();

-- company_recruits
alter table public.company_recruits drop constraint company_recruits_user_id_fkey;
alter table public.company_recruits drop constraint company_recruits_enrolled_by_fkey;
alter table public.company_recruits alter column user_id type text using user_id::text;
alter table public.company_recruits alter column enrolled_by drop default;
alter table public.company_recruits alter column enrolled_by type text using enrolled_by::text;
alter table public.company_recruits alter column enrolled_by set default public.requesting_user_id();

-- daily_checkins
alter table public.daily_checkins drop constraint daily_checkins_user_id_fkey;
alter table public.daily_checkins alter column user_id drop default;
alter table public.daily_checkins alter column user_id type text using user_id::text;
alter table public.daily_checkins alter column user_id set default public.requesting_user_id();

-- handoff_requests
alter table public.handoff_requests drop constraint handoff_requests_user_id_fkey;
alter table public.handoff_requests alter column user_id drop default;
alter table public.handoff_requests alter column user_id type text using user_id::text;
alter table public.handoff_requests alter column user_id set default public.requesting_user_id();

-- insight_state, insights (written by the service role only: no default)
alter table public.insight_state drop constraint insight_state_user_id_fkey;
alter table public.insight_state alter column user_id type text using user_id::text;

alter table public.insights drop constraint insights_user_id_fkey;
alter table public.insights alter column user_id type text using user_id::text;

-- profiles
alter table public.profiles drop constraint profiles_user_id_fkey;
alter table public.profiles alter column user_id drop default;
alter table public.profiles alter column user_id type text using user_id::text;
alter table public.profiles alter column user_id set default public.requesting_user_id();

-- tool_sessions
alter table public.tool_sessions drop constraint tool_sessions_user_id_fkey;
alter table public.tool_sessions alter column user_id drop default;
alter table public.tool_sessions alter column user_id type text using user_id::text;
alter table public.tool_sessions alter column user_id set default public.requesting_user_id();


-- ---------------------------------------------------------------------
-- 4. Functions.
-- ---------------------------------------------------------------------

-- 4a. Every function that reads auth.uid() reads requesting_user_id()
--     instead. Nothing else in them changes, and their grants are kept:
--     insight_data_through, insight_patterns, insight_stats, is_commander,
--     is_company_commander, my_company_id, my_membership.
do $$
declare
  f record;
begin
  for f in
    select pg_get_functiondef(p.oid) as def
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and pg_get_functiondef(p.oid) like '%auth.uid()%'
  loop
    execute replace(f.def, 'auth.uid()', 'public.requesting_user_id()');
  end loop;
end;
$$;

-- 4b. The insight-generation functions take the user id as a parameter:
--     `p_user_id uuid` becomes `p_user_id text`. A different parameter type
--     is a different function, so the uuid versions are dropped.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure::text as signature, pg_get_functiondef(p.oid) as def
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('claim_insight_generation', 'complete_insight_generation', 'fail_insight_generation')
       and pg_get_function_identity_arguments(p.oid) like 'p_user_id uuid%'
  loop
    execute 'drop function ' || f.signature;
    execute replace(f.def, 'p_user_id uuid', 'p_user_id text');
  end loop;
end;
$$;

-- New functions start out callable by everyone; these three are for the
-- service role only, as in 004.
revoke all on function public.claim_insight_generation(text, integer)            from public, anon, authenticated;
revoke all on function public.complete_insight_generation(text, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.fail_insight_generation(text, uuid, text)          from public, anon, authenticated;
grant execute on function public.claim_insight_generation(text, integer)            to service_role;
grant execute on function public.complete_insight_generation(text, uuid, jsonb, text) to service_role;
grant execute on function public.fail_insight_generation(text, uuid, text)          to service_role;


-- ---------------------------------------------------------------------
-- 5. The policies from section 2, now comparing with requesting_user_id().
--    `(select …)` lets Postgres work the id out once per query, not per row.
-- ---------------------------------------------------------------------
create policy "see own commander row" on public.commanders
  for select to authenticated using (user_id = (select public.requesting_user_id()));

create policy "commanders create companies" on public.companies
  for insert to authenticated
  with check (public.is_commander() and created_by = (select public.requesting_user_id()));

create policy "see own company assignments" on public.company_commanders
  for select to authenticated using (user_id = (select public.requesting_user_id()));

create policy "recruit sees own enrolment" on public.company_recruits
  for select to authenticated using (user_id = (select public.requesting_user_id()));

create policy "own checkins: select" on public.daily_checkins
  for select to authenticated using (user_id = (select public.requesting_user_id()));
create policy "own checkins: insert" on public.daily_checkins
  for insert to authenticated with check (user_id = (select public.requesting_user_id()));
create policy "own checkins: update" on public.daily_checkins
  for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));
create policy "own checkins: delete" on public.daily_checkins
  for delete to authenticated using (user_id = (select public.requesting_user_id()));

create policy "own handoffs: select" on public.handoff_requests
  for select to authenticated using (user_id = (select public.requesting_user_id()));
create policy "own handoffs: insert (flag on)" on public.handoff_requests
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()) and public.flag_enabled('paracounsellor_handoff'));
create policy "own handoffs: delete" on public.handoff_requests
  for delete to authenticated using (user_id = (select public.requesting_user_id()));

create policy "own insights: select" on public.insights
  for select to authenticated using (user_id = (select public.requesting_user_id()));

create policy "own profile: select" on public.profiles
  for select to authenticated using (user_id = (select public.requesting_user_id()));
create policy "own profile: insert" on public.profiles
  for insert to authenticated with check (user_id = (select public.requesting_user_id()));
create policy "own profile: update" on public.profiles
  for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

create policy "own tool sessions: select" on public.tool_sessions
  for select to authenticated using (user_id = (select public.requesting_user_id()));
create policy "own tool sessions: insert" on public.tool_sessions
  for insert to authenticated with check (user_id = (select public.requesting_user_id()));
create policy "own tool sessions: delete" on public.tool_sessions
  for delete to authenticated using (user_id = (select public.requesting_user_id()));


-- ---------------------------------------------------------------------
-- 6. journal_entries and onboarding_preferences: the same three steps.
--    Their policies keep the role they had (public).
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.journal_entries') is not null then
    drop policy if exists "Users can view own journal entries"   on public.journal_entries;
    drop policy if exists "Users can insert own journal entries" on public.journal_entries;
    drop policy if exists "Users can update own journal entries" on public.journal_entries;
    drop policy if exists "Users can delete own journal entries" on public.journal_entries;

    alter table public.journal_entries drop constraint if exists journal_entries_user_id_fkey;
    alter table public.journal_entries alter column user_id type text using user_id::text;

    create policy "Users can view own journal entries" on public.journal_entries
      for select using (user_id = (select public.requesting_user_id()));
    create policy "Users can insert own journal entries" on public.journal_entries
      for insert with check (user_id = (select public.requesting_user_id()));
    create policy "Users can update own journal entries" on public.journal_entries
      for update
      using (user_id = (select public.requesting_user_id()))
      with check (user_id = (select public.requesting_user_id()));
    create policy "Users can delete own journal entries" on public.journal_entries
      for delete using (user_id = (select public.requesting_user_id()));
  end if;

  if to_regclass('public.onboarding_preferences') is not null then
    drop policy if exists "Users can view own onboarding preferences"   on public.onboarding_preferences;
    drop policy if exists "Users can insert own onboarding preferences" on public.onboarding_preferences;
    drop policy if exists "Users can update own onboarding preferences" on public.onboarding_preferences;
    drop policy if exists "Users can delete own onboarding preferences" on public.onboarding_preferences;

    alter table public.onboarding_preferences drop constraint if exists onboarding_preferences_user_id_fkey;
    alter table public.onboarding_preferences alter column user_id type text using user_id::text;

    create policy "Users can view own onboarding preferences" on public.onboarding_preferences
      for select using (user_id = (select public.requesting_user_id()));
    create policy "Users can insert own onboarding preferences" on public.onboarding_preferences
      for insert with check (user_id = (select public.requesting_user_id()));
    create policy "Users can update own onboarding preferences" on public.onboarding_preferences
      for update
      using (user_id = (select public.requesting_user_id()))
      with check (user_id = (select public.requesting_user_id()));
    create policy "Users can delete own onboarding preferences" on public.onboarding_preferences
      for delete using (user_id = (select public.requesting_user_id()));
  end if;
end;
$$;
```

</details>

**To undo:** there is no automatic reverse. It would mean dropping the 26
policies, changing the 13 columns back to `uuid`, re-adding the links to
`auth.users`, and restoring the functions from migrations 001–004. That only
works while no row holds a Clerk id.

### Test run after change 2

One script acted as two made-up Clerk users (`user_testA`, `user_testB`) by
setting the request's token claims, then deleted its own test rows.

| Check | Result |
|---|---|
| `requesting_user_id()` as A | `user_testA` |
| A inserts a check-in with no user id given | Saved with `user_id = user_testA` |
| A reads check-ins | 1 row (their own) |
| `my_membership()` as A | Not a commander, no company, has a profile |
| `insight_stats()` as A | Counts 1 check-in |
| A inserts a check-in as B | Refused by row-level security |
| A calls `claim_insight_generation` | Refused: permission denied |
| B reads A's check-ins and profile | 0 rows |
| B deletes all check-ins | 0 deleted |
| Service role calls `claim_insight_generation('user_testA')` | Works: "not enough data" |
| Clean-up | 1 test check-in and 1 test profile removed; tables back to 0 rows |

Structure checks afterwards: 0 user columns still `uuid`, 0 links to the
`auth` schema, 0 policies and 0 functions still using `auth.uid()`, 43
policies in total (same as before).

This proves the database rules work with Clerk-style ids. It does **not**
prove Supabase accepts a real Clerk token: that needs change 3 and the
smoke test.

<details>
<summary>The test script</summary>

```sql
create temp table t_results (n serial, step text, result text) on commit drop;
grant all on t_results to authenticated, anon;
grant usage on sequence t_results_n_seq to authenticated, anon;

-- Act as Clerk user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"user_testA","role":"authenticated","iss":"https://hip-mastodon-90.clerk.accounts.dev"}', true);
insert into t_results (step, result) select 'A: requesting_user_id()', public.requesting_user_id();
insert into public.daily_checkins (mood_id) values (2);
insert into public.profiles (support_preference) values ('any');
insert into t_results (step, result) select 'A: sees own check-ins', count(*)::text || ' row, user_id = ' || max(user_id) from public.daily_checkins;
insert into t_results (step, result) select 'A: my_membership()', public.my_membership()::text;
insert into t_results (step, result) select 'A: is_commander()', public.is_commander()::text;
insert into t_results (step, result) select 'A: insight_stats() check-ins', (public.insight_stats() ->> 'checkins');
insert into t_results (step, result) select 'A: journal_entries readable', count(*)::text || ' rows, no error' from public.journal_entries;
do $$
begin
  insert into public.daily_checkins (user_id, mood_id) values ('user_testB', 1);
  insert into t_results (step, result) values ('A: insert a check-in as B', 'ALLOWED (wrong)');
exception when others then
  insert into t_results (step, result) values ('A: insert a check-in as B', 'refused: ' || sqlerrm);
end;
$$;
do $$
begin
  perform public.claim_insight_generation('user_testA');
  insert into t_results (step, result) values ('A: call claim_insight_generation', 'ALLOWED (wrong)');
exception when others then
  insert into t_results (step, result) values ('A: call claim_insight_generation', 'refused: ' || sqlerrm);
end;
$$;

-- Act as Clerk user B
select set_config('request.jwt.claims', '{"sub":"user_testB","role":"authenticated"}', true);
insert into t_results (step, result) select 'B: requesting_user_id()', public.requesting_user_id();
insert into t_results (step, result) select 'B: sees A''s check-ins', count(*)::text from public.daily_checkins;
insert into t_results (step, result) select 'B: sees A''s profile', count(*)::text from public.profiles;
with d as (delete from public.daily_checkins returning 1)
insert into t_results (step, result) select 'B: deletes A''s check-ins', count(*)::text || ' deleted' from d;

-- Back to the database owner: service-role path, then clean up the test rows
reset role;
select set_config('request.jwt.claims', '', true);
insert into t_results (step, result) select 'service: claim_insight_generation(text)', public.claim_insight_generation('user_testA')::text;
with d as (delete from public.daily_checkins where user_id like 'user_test%' returning 1)
insert into t_results (step, result) select 'cleanup: test check-ins removed', count(*)::text from d;
with d as (delete from public.profiles where user_id like 'user_test%' returning 1)
insert into t_results (step, result) select 'cleanup: test profiles removed', count(*)::text from d;
delete from public.insight_state where user_id like 'user_test%';

select step, result from t_results order by n;
```

</details>

### Change 3: Clerk added as a provider in Supabase

- **When:** 14 Nov 2026
- **Who:** Jovan, in the Supabase dashboard (no connector tool can do it)
- **Where:** Supabase project `DSCC` → Authentication → Sign In / Providers
  → Third-Party Auth → Clerk, domain `hip-mastodon-90.clerk.accounts.dev`
- **Why:** this is what makes Supabase accept a token signed by Clerk.
- **Checked:** yes, by the smoke test on 14 Nov (see change 6): Supabase
  accepted a real Clerk session token.
- **To undo:** remove the provider from the same list.

### Change 4: Clerk foreign tables closed to the public API

- **When:** 14 Nov 2026
- **Where:** Supabase project `DSCC`, schema `public`
- **How:** Supabase connector, `apply_migration`, recorded as
  `lock_clerk_foreign_tables`.
- **File:** `db/migrations/006_lock_clerk_foreign_tables.sql` in the backend
  repo (untracked, not committed).
- **Why:** `public.user`, `public.organizations` and `public.redirect_urls`
  are foreign tables that read straight from Clerk (server
  `clerk_auth_server`). Every privilege on them was granted to `anon` and
  `authenticated`, and foreign tables ignore row-level security. Anyone
  holding the public Supabase key could read the Clerk user list.

The statement it runs for each of the three tables that exists:

```sql
revoke all on public."user" from anon, authenticated;
revoke all on public.organizations from anon, authenticated;
revoke all on public.redirect_urls from anon, authenticated;
```

| | `anon` | `authenticated` | `service_role` |
|---|---|---|---|
| Before | read and write | read and write | read |
| After | no access | no access | read (unchanged) |

- **Checked:** `has_table_privilege` reports no read and no write for
  `anon` and `authenticated` on all three, and read still allowed for
  `service_role`.
- **Not fixed:** Supabase grants every new table in `public` to the API
  roles by default, so a new foreign table would be exposed the same way.
  Keep foreign tables in a schema the API doesn't expose.
- **To undo:** `grant select on public."user", public.organizations,
  public.redirect_urls to authenticated;` (don't: nothing in the backend
  reads them).

### Change 5: The API verifies Clerk tokens

- **When:** 14 Nov 2026
- **Where:** backend repo, working tree on `main`. **Nothing is committed.**
- **Why:** `authenticate.js` checked tokens with Supabase's own login
  (`supabase.auth.getUser`), so it refused every Clerk token.

What a request goes through now:

1. The app sends its Clerk session token as `Authorization: Bearer <token>`.
2. `src/lib/clerk.js` verifies it with Clerk's SDK (`verifyToken` from
   `@clerk/backend`).
3. The same token is handed to Supabase, which runs the query as that user
   under row-level security.
4. `req.auth.userId` is the Clerk user id, the same value the database
   reads as `requesting_user_id()`.

| Outcome | Response |
|---|---|
| No or malformed `Authorization` header | 401 `UNAUTHENTICATED` |
| Bad, expired, forged or foreign token | 401 `INVALID_TOKEN` |
| No Clerk key set, a wrong secret key, or Clerk unreachable | 503 `AUTH_UNAVAILABLE` |
| Token is fine but Supabase refuses it | 500 `DATABASE_ERROR` |

Files:

| File | Change |
|---|---|
| `package.json`, `package-lock.json` | Added `@clerk/backend` 3.29.0. Added scripts `start` (`node src/app.js`) and `test` (`NODE_ENV=test node --test`); `test` was npm's placeholder |
| `src/lib/clerk.js` | **New.** Wraps the SDK; sorts failures into "invalid token" and "our side is unavailable" |
| `src/middleware/authenticate.js` | Verifies with Clerk in place of `supabase.auth.getUser`. The rest (membership lookup, `req.auth`, `req.db`) is unchanged |
| `src/config.js` | Reads `CLERK_JWT_KEY`, `CLERK_SECRET_KEY`, `CLERK_AUTHORIZED_PARTIES` |
| `src/routes/index.js` | Builds the Clerk verifier as an injectable dependency (`clerk`) |
| `src/lib/supabase.js` | Removed `createAuthClient()`, which only existed to verify Supabase tokens |
| `src/app.js` | Removed `/api/signup`, `/api/login`, `/api/logout`, `/api/profile` and the Supabase client they used. They now return 404 |
| `src/refreshsession.js` | **Deleted.** A standalone copy of the same login routes plus `/api/refresh`; nothing loaded it |
| `.env.example` | **New.** Every environment variable, with no values |
| `test/authenticate.test.js` | **New.** 14 tests |

New environment variables (backend `.env`):

| Variable | Needed | What it is |
|---|---|---|
| `CLERK_SECRET_KEY` | One of these two | Clerk dashboard → API keys → Secret keys. The SDK fetches the signing keys from Clerk with it |
| `CLERK_JWT_KEY` | One of these two | The instance's public key (PEM). Verifies with no network call; wins if both are set. May be written on one line with `\n` |
| `CLERK_AUTHORIZED_PARTIES` | Optional | Comma-separated web origins allowed to have issued a token, e.g. `http://localhost:8081` |

Two things learned from the SDK (3.29.0) while testing:

- **Its `authorizedParties` option rejects tokens with no `azp` claim.**
  Tokens from the native app have no web origin, so turning that option on
  would lock the iOS app out. The check is done in `src/lib/clerk.js`
  instead: a token *with* an origin must be on the list; a token with none
  passes.
- **It only accepts tokens whose header says they are session tokens**
  (`cat: cl_B7d4PD111AAA`). Real Clerk session tokens carry it. A token
  made from a Clerk JWT template is a different category and is refused.

**Checked:** `npm test` in the backend, 14 of 14 passing. The tests use the
real SDK against a throwaway key pair, so no network and no real keys:

- A genuine token gives the Clerk user id; a one-line `\n` key works.
- Expired, signed by another key, changed after signing, and garbage tokens
  are all "invalid".
- With allowed origins set: an unknown web origin is refused, a native
  token passes.
- No key set, an unreachable Clerk, and a wrong secret key are
  "unavailable", not "invalid".
- Over HTTP: 401 without a header; 401 for a bad token with Supabase never
  called; 200 for a genuine token with the same token passed to Supabase;
  500 when Supabase refuses.
- The whole app boots, the four old login routes return 404, and a guarded
  route returns 401 without a token.

**Not checked:** a real Clerk token against the real Supabase project. The
backend `.env` has no Clerk key yet, so a running server answers every
request with 503 until one is added.

**To undo:** `git checkout -- .` and delete the new files in the backend
repo (nothing is committed), then `npm install`.

### Change 6: Bad `CLERK_JWT_KEY` stops the server; smoke-test script added

- **When:** 14 Nov 2026
- **Where:** backend repo, working tree on `main`. Not committed.
- **Why:** the backend `.env` had the Clerk **publishable key** (`pk_test_…`)
  in `CLERK_JWT_KEY`. The server prefers that variable over the secret key,
  so every real token would have been refused as "invalid".

| File | Change |
|---|---|
| `src/config.js` | `CLERK_JWT_KEY` must parse as a PEM public key, or `loadConfig()` throws a clear error (the value is never echoed) |
| `test/authenticate.test.js` | Test for that; the "app boots" test no longer depends on the local `.env`. 15 tests |
| `package.json` | Added script `smoke` (`node scripts/smoke.js`). The script is not named `*-test.js`, because `node --test` would run it as a unit test |
| `scripts/smoke.js` | **New.** `npm run smoke -- <user id or email>`: gets a short-lived session token from Clerk (dev instances only), calls Supabase and this API with it, revokes the session, prints PASS/FAIL. Never prints the token or keys |

- **Checked:** `CLERK_SECRET_KEY` is accepted by Clerk and belongs to this
  instance. With the real `.env`, the server answered 401 to no token, a
  garbage token and a forged Clerk-shaped token.
- **Fixed by Jovan afterwards:** `CLERK_JWT_KEY` in `.env` now holds the
  instance's PEM public key. (The assistant did not edit `.env`; a tool
  permission blocked it.) The server starts again.
- **Smoke test result:** run by Jovan on 14 Nov with `npm run smoke`; all
  checks passed. A real Clerk session token was accepted by Supabase and by
  the API, and the same route without a token was refused. This also
  confirms change 3 (Clerk as a provider in Supabase).
- **Incident:** while inspecting the shape of `.env`, a redaction missed and
  the value of `SUPABASE_SERVICE_ROLE_KEY` was printed into the assistant
  session's tool output. Rotate that key in Supabase and update `.env`.

### Change 7: The app calls the API; Support screens read from it

- **When:** 14 Nov 2026
- **Where:** this repo, branch `feature/api-client` (from `feature/platoon`).
  **Not committed.**
- **Why:** first use of the backend from the app. The Support screens are
  read-only, so nobody's data is at risk while the plumbing is new.

| File | Change |
|---|---|
| `src/lib/api.js` | **New.** `api(path, { method, body, signal })`: attaches the Clerk session token, parses the backend's `{ error: { code, message } }` into a thrown `ApiError` |
| `src/data/support-store.js` | **New.** `useSupport()` gives `{ resources, urgent, source }`: the built-in copy first, replaced by `GET /api/support/resources` when it answers |
| `src/data/support.js` | Now `BUNDLED_SUPPORT`, in the API's shape: a copy of the `support_resources` table as of 14 Nov. Replaces the `SOS`, `MINDLINE`, `SAF_HOTLINE` constants |
| `src/lib/support-links.js` | `openInApp(url)` replaces `openMindline()`; WhatsApp numbers written the local way ("9151 1767") get Singapore's 65 |
| `src/app/(tabs)/support.jsx` | Renders `resources` from the store. Tags, highlight and tap action come from the data |
| `src/app/urgent-help.jsx` | Renders `urgent`, then the everyday phone lines. The WhatsApp sheet works for any service with a WhatsApp number |
| `.env.example` | Added `EXPO_PUBLIC_API_URL`, with notes for simulator, phone and Android emulator |

How `api()` behaves:

| Situation | What happens |
|---|---|
| Nobody signed in | Throws `SIGNED_OUT`; nothing is sent |
| Backend answers 401 | One retry with a freshly issued token, then the backend's error |
| Network failure on a read (`GET`) | One retry, then `NETWORK` |
| Network failure on a write | No retry (it could save twice); `NETWORK` |
| No answer in 15 s | `TIMEOUT` |
| Backend error | `ApiError` with the backend's `code`, `message` and HTTP `status` |
| No address in a production build | `NOT_CONFIGURED` |

The backend's address is `EXPO_PUBLIC_API_URL`. In development it falls back
to `http://localhost:3000`, which the iOS simulator and the web build reach.
A real phone needs the computer's LAN address in `.env`.

How the Support screens behave:

- **They never wait on the network.** The built-in copy shows at once; the
  backend's list replaces it when it arrives. A failed request changes
  nothing on screen, so there is no loading or error state.
- **Urgent help is never empty.** If the backend returns no urgent lines,
  the built-in ones stay.
- **Signed out** (Urgent help has no sign-in check): the built-in copy.
  Signing out also drops a list fetched for the previous person, because
  the backend filters it per user.
- **The list is cleaned on arrival:** entries with no name are dropped and
  only `https://` links are kept.
- **A unit's paraCounsellor:** when the backend returns a name for the
  recruit's company, the sheet shows it. Otherwise it shows the how-to text.

What changed on screen, because the built-in copy now mirrors the database:

- Urgent help lists national mindline 1771, SOS, then **Emergency 995**
  (new), then the SAF hotline. Before: SOS, 1771, SAF hotline.
- SOS's and mindline 1771's descriptions are the database's wording.
- mindline 1771 also has "Text on WhatsApp instead" (6669 1771).
- The SAF hotline card gained a "24/7" tag.

**Checked:**

- 19 logic tests in Node: every row of the `api()` table above, the cleaning
  rules, the empty-urgent fallback, the paraCounsellor, and the WhatsApp
  numbers. They are throwaway scripts, not in the repo (the app has no test
  runner).
- No undeclared names in the six files; the iOS bundle exports.
- In a browser, signed out: Urgent help renders all four lines, and the
  WhatsApp sheet opens for SOS with "Use mindline.sg instead". No console
  errors.
- The backend answers the browser's pre-flight request for `Authorization`
  from `http://localhost:8081`.

**Not checked:** the signed-in app fetching from the running backend, on
web or iOS. That needs a sign-in. To check: start the backend
(`npm start`), open the Support tab signed in, and look for a
`/api/support/resources` request answering 200 (web: the browser's Network
tab). On web the app must be on `http://localhost:8081`, the only origin in
`CLERK_AUTHORIZED_PARTIES`.

**To undo:** `git checkout -- .` and delete `src/lib/api.js` and
`src/data/support-store.js` (nothing is committed).

### Change 8: Joining a company with a section's code

- **When:** 14–15 Nov 2026
- **Where:** the database, the backend repo (`main`, working tree) and this
  repo (`feature/api-client`). **Nothing is committed.**
- **Why:** most of the API refuses anyone who isn't enrolled in a company
  (Tools, Insights, upcoming milestones), and only a commander could enrol
  someone. Recruits now join themselves with a code, which is what the app's
  Q4–Q6 screens were designed for.
- **Decided earlier:** one code per **section**, e.g. `BRAVO-P3-S2-7K2Q`.

**Database** (Supabase connector, `apply_migration`, recorded as
`join_codes`; file `db/migrations/007_join_codes.sql` in the backend repo):

| Object | What it is |
|---|---|
| `company_recruits.platoon`, `.section` | New columns (1–20, or null for someone a commander enrolled without saying) |
| `join_codes` | One row per code: company, platoon, section, `active`, optional `expires_at`. Stored without dashes, in capitals. Only that company's commanders can read or change it |
| `join_code_attempts` | One row per wrong guess. No access for app users at all |
| `preview_join_code(code)` | What a code leads to, without joining |
| `join_with_code(code)` | Join that section, or move to it if already enrolled |
| `leave_company()` | Remove the caller's own enrolment. Their own data is untouched |
| `my_platoon()` | The caller's current enrolment, or null |

Rules the functions enforce:

- They only ever act for the signed-in caller. Signed-out callers are refused.
- A code works while it is `active`, before its `expires_at`, and until the
  company's `end_date` (POP). After that it is "expired".
- **Ten wrong guesses in 15 minutes** lock that user out for the rest of the
  window, for right codes too. An expired code is not counted as a guess.
- A commander account can't join as a recruit.
- Recruits can't read `join_codes` and can't insert into `company_recruits`
  directly.

**Sample data** (`db/seeds/dev_join_codes.sql`, run with `execute_sql`; not a
migration). **Not real units:** Bravo Company and Alpha Company, cohort
10/26, 23 Oct to 25 Dec 2026, with three codes:

| Code | Leads to |
|---|---|
| `BRAVO-P3-S2-7K2Q` | Bravo Company · Platoon 3 · Section 2 |
| `BRAVO-P3-S1-9F4W` | Bravo Company · Platoon 3 · Section 1 |
| `ALPHA-P1-S1-4M8T` | Alpha Company · Platoon 1 · Section 1 |

Remove them before real users: `delete from public.companies where
batch_number = '10/26' and name in ('Bravo Company', 'Alpha Company');`
(their codes go with them).

**Backend:**

| File | Change |
|---|---|
| `src/services/joinService.js` | **New.** Calls the four functions and turns their answers into API responses |
| `src/routes/join.js` | **New.** The four routes below; any signed-in user |
| `src/routes/index.js`, `src/app.js` | Registers them |
| `test/join.test.js` | **New.** 10 tests |
| `scripts/smoke.js` | Also checks `GET /api/join`, and looks up a code if one is given as a second argument. Read-only |

| Route | Does | Answers |
|---|---|---|
| `GET /api/join` | Current link | `{ link }` or `{ link: null }` |
| `POST /api/join/preview` `{ code }` | Looks up a code | `{ link }` |
| `POST /api/join` `{ code }` | Joins or moves | `{ link }` with `linkedAt` |
| `DELETE /api/join` | Leaves | `{ left: true \| false }` |

A `link` is `{ companyId, company, cohort, platoon, section, endsOn,
linkedAt }`.

| Refusal | Status and code |
|---|---|
| No section has that code | 404 `CODE_NOT_FOUND` |
| Switched off, expired, or company passed out | 410 `CODE_EXPIRED` |
| Ten wrong guesses in 15 minutes | 429 `TOO_MANY_ATTEMPTS` |
| Commander account | 403 `RECRUITS_ONLY` |
| Missing, too short (under 8 letters and digits) or overlong | 400 `INVALID_CODE`; not sent to the database, so not counted as a guess |

**App:**

| File | Change |
|---|---|
| `src/data/platoon-store.js` | Rewritten on `api()`: `usePlatoon()` gives `{ link, loaded, error }`; `previewCode`, `joinPlatoon`, `leavePlatoon`. The two in-memory sample codes are gone |
| `src/app/join.jsx` (Q4, Q5) | **Four** code boxes (company, platoon, section, code). When all are filled, asks the backend and shows "✓ … found" or the backend's message. Typing a dash or space moves to the next box. Q5's button joins and shows a busy state and any error |
| `src/app/platoon.jsx` (Q6) | Reads the link from the backend; shows the section and the company's real POP date; leaving is confirmed, shows a busy state, and stays put if it fails. A "couldn't load" state with Try again |
| `src/app/settings.jsx` | "Your platoon" row shows e.g. "Bravo · P3 S2", "Not joined", or blank while loading |

Wording that changed because codes are per section: Q4 says "Your section
commander shares a code"; Q5 says commanders see "Totals for your platoon
and your section" and "Nothing at all for any group with fewer than 10
people in it".

**Checked:**

- **Database functions, in SQL, as two made-up users** (test rows removed
  afterwards; 0 enrolments and 0 attempts left): preview with lower case and
  dashes; wrong, switched-off and past-expiry codes; joining; moving to
  another section (one row, updated); `my_membership()` then reports the
  company; leaving; a second user sees nothing of the first; direct insert
  into `company_recruits` refused; `join_codes` unreadable; the 11th guess
  and a right code while locked out both refused; signed-out callers refused.
- **Backend:** `npm test`, 25 of 25 (10 new): every route, each refusal's
  status, validation, commanders, database failure, no token.
- **App logic:** 10 throwaway Node tests of the store (not in the repo);
  no undeclared names; the iOS bundle exports.

**Not checked:** the screens themselves, signed in, on web or iOS, and the
routes with a real Clerk token. To check the routes:
`npm run smoke -- <user> BRAVO-P3-S2-7K2Q` in the backend.

**Not built:**

- **Unlinking at POP.** A code stops working after the company's
  `end_date`, but existing enrolments are not removed on that date. Needs a
  scheduled job.
- **Any commander view.** Q5 tells recruits what commanders see; no totals
  query and no "fewer than 10" floor exist yet. Do not ship Q5's wording
  ahead of them.
- **A way for commanders to create codes** other than SQL.
- **Per-store on/off switch** (board, phase 2): the platoon store has no
  in-memory fallback now. If the backend is down, Q4 says it couldn't check
  the code and Q6 offers Try again.

**To undo:** in the app and backend, `git checkout -- .` plus deleting the
new files. In the database: drop the four functions,
`join_codes_normalise()`, `normalise_join_code(text)`, the tables
`join_codes` and `join_code_attempts`, and the two `company_recruits`
columns.

### Change 9: Team documentation updated

- **When:** 15 Nov 2026
- **Where:** the `Documentation` repo (`../Documentation`, the GitBook site
  synced from `DSCC-Mental-Health/Documentation`). **Not committed, not
  pushed,** so the GitBook site is unchanged until it is.
- **Why:** the site held the original design for about 35 endpoints. It said
  nothing about what is built, and several facts were out of date (base path
  `/api/v1` on port 4000, `@clerk/express`, UUID user ids).

| File | Change |
|---|---|
| `backend/README.md` | Facts table now has "today" and "planned" columns; real authentication flow and roles; a table of 7 decisions the team still has to make |
| `backend/SUMMARY.md` | Table of contents with the new pages |
| `backend/whats-built.md` | **New.** Every endpoint with its status: 13 built, 11 written but not connected, 14 planned, 5 removed |
| `backend/getting-started.md` | **New.** Run it, every environment variable, `npm test`, `npm run smoke`, where things are |
| `backend/sign-in.md` | **New.** How Clerk and Supabase fit together, and the do/don't rules for new code |
| `backend/database.md` | **New.** Tables, functions, migrations 001–007, rules, sample data, where files and database disagree |
| `backend/adding-an-endpoint.md` | **New.** Step-by-step with code, a checklist, and what to change in `checkinsJournal.js` |
| `backend/calling-the-api-from-the-app.md` | **New.** `api()`, the store pattern, what the app uses today |
| `backend/errors.md` | The real error shape and every code in use; the design's codes kept as "planned" |
| `backend/changelog.md` | **New.** Changes 1–8 of this log, condensed, with what each teammate must do |
| `backend/main-functionality/joining-a-company.md` | **New.** The four `/join` routes |
| `backend/main-functionality/insights-tools-support-hub-and-bmt-events.md` | Marked built; real request and response shapes |
| The other four pages under `main-functionality/` | A status line, "what exists today", and points to settle before building. The original design text is kept |
| `api-reference/openapi.yaml` | **New.** OpenAPI 3.0 description of the 13 built endpoints |

- **Checked:** the 13 routes in `openapi.yaml` and on the What's built page
  are exactly the 13 the server registers (compared by script); the spec
  parses and all 64 of its references resolve; all 75 links between pages
  point at a real page and heading; every page is in the table of contents.
- **Not checked:** how the pages render on GitBook, including the hint
  blocks.
- **Left as it was:** `api-reference/SUMMARY.md` still points the API
  Reference tab at GitBook's sample "petstore" spec. `openapi.yaml` has to be
  added in GitBook (OpenAPI → add specification) and that page pointed at it.
- **Left out on purpose:** the Supabase secret-key incident from change 6.
  It is in this log only.

### Change 10: Web version on Expo Hosting, pointed at the Render backend

- **When:** 30 Nov 2026
- **Where:** this repo, branch `feature/api-client`; Expo (team account
  `dscc-mental-health`). **Not committed.**
- **Why:** to put the web version online, talking to the backend Jovan runs
  on Render.

What was done:

1. Switched this repo's checkout from `main` to `feature/api-client`.
   `main` does not build: after merging `feature/support` and
   `feature/milestone-reflections`, `src/app/reflect/[id].jsx` both imports
   the shared `Callout` and declares its own. `feature/api-client` already
   removes the local one.
2. `npx eas-cli@latest init --non-interactive --force` created the Expo
   project `@dscc-mental-health/dscc-mental-health`. `app.json` gained
   `owner`, `extra.eas.projectId` and `extra.router` (`eas init` also
   re-indented the file with spaces; tabs were put back).
3. **New file `.env.production`** with `EXPO_PUBLIC_API_URL` set to the
   Render address. `npx expo export` reads it; `npx expo start` does not, so
   local development still uses `localhost:3000`. It holds no secret.
4. `npx expo export --platform web --clear`, then
   `npx eas-cli@latest deploy`. `--clear` matters: without it Metro reused
   a cached bundle built before the address existed.

Before and after:

| | Before | After |
|---|---|---|
| Web version | Only on this computer | Preview at `https://steady-dscc--qbep0zirhn.expo.app` (an earlier preview without the API address is `--90eaxgmeyl`) |
| Backend address in web builds | None (the app fell back to bundled support data) | The Render address |

- **Checked:** the site loads, including opening a page directly
  (`/urgent-help`) and the login screen; Clerk starts on that address
  (development instance); no console errors. From the deployed page, a call
  to Render comes back with Render's JSON (CORS allows it). Render's `/`
  answers, `/api/join` answers 401 `UNAUTHENTICATED` (so the join routes
  are deployed), and an unknown route 404 `NOT_FOUND`.
- **Found:** Render has **no Clerk key**. A made-up token gets 503
  `AUTH_UNAVAILABLE`; the same token against this code with any key set gets
  401 `INVALID_TOKEN` (checked locally). Until `CLERK_JWT_KEY` is set on
  Render, nothing signed in works there, from the web or the phone.
- **Not checked:** signing in on the web and using the API as a signed-in
  user (needs the Render key first, and a sign-in by Jovan).
- **Fixed the same day:** Jovan set `CLERK_JWT_KEY` on Render. A made-up
  token now gets 401 `INVALID_TOKEN`.
- **Then found:** a real sign-in on the web passed Clerk on Render but got
  500 `DATABASE_ERROR` "Could not load your account" (the
  `my_membership()` call in `authenticate`). Cause: the Supabase project
  **DSCC was paused** (status `INACTIVE`), as free projects are after about
  a week without activity. Restoring it is a dashboard job for Jovan.
- **Undo:** delete `.env.production`; remove `owner` and `extra` from
  `app.json`; deployments can be deleted on the Expo dashboard
  (Hosting → Deployments).

### Change 11: Team documentation updated for Render, Expo Hosting and Sentry

- **When:** 3 Dec 2026
- **Where:** the `Documentation` repo (`../Documentation`). **Not committed,
  not pushed,** so the GitBook site is unchanged until it is. Nothing in
  this repo changed apart from this entry.
- **Why:** the site still said the backend was "not deployed yet", that the
  Clerk work was "on Jovan's machine and not pushed", and had nothing on the
  web version or Sentry. Since then the backend's `api-change` branch was
  merged into its `main` (30 Nov, pull request #2) and runs on Render, and
  `feature/api-client` here gained Expo Hosting (change 10) and Sentry
  (commit `bc3e5db`, 30 Nov).

| File | Change |
|---|---|
| `backend/README.md` | Production base URL is the Render address; CORS "planned" names the Expo Hosting origin instead of Vercel; open decision 1 mentions Render |
| `backend/whats-built.md` | "Not on GitHub yet" warning replaced: merged into `main` and on Render. Both base URLs. `/debug-sentry` flagged as live on Render. Note that only `feature/api-client` calls the API. `GET /health` added to "Not built anywhere". Checked date 3 Dec |
| `backend/getting-started.md` | **New section** "The hosted backend on Render" (`#render`): address, settings the repo needs, which variables matter on Render (`CLERK_JWT_KEY`, `CLERK_AUTHORIZED_PARTIES` must list the Expo origin if set), three checks without signing in, and the Supabase pause / Render sleep warning. A `curl` example against Render |
| `backend/calling-the-api-from-the-app.md` | Status line (pushed, not merged; `main` doesn't build). `.env.production` and the Render address in the address table. **New sections** "The hosted web version" (`#hosted`: Expo project, preview and production addresses, deploy commands, no `eas.json`) and "Crash reporting with Sentry" (`#sentry`: variables and the privacy rules in `src/lib/sentry.js`) |
| `backend/changelog.md` | Status note updated to 3 Dec. **New section** "16–30 Nov 2026" with what to do, changes 8–11 (merge, Render, Expo Hosting, Sentry) and what was found |
| `api-reference/openapi.yaml` | Render added as the first server; date in the description |

The docs give `https://steady-dscc--5rbda2v1sc.expo.app` as the latest web preview, matching Still to do.

- **Checked:** every link between pages points at a real page and heading
  (script); `openapi.yaml` still parses; the `Callout` clash on `main` and
  the merge of pull request #2 were read from git.
- **Not checked:** the Render and Expo addresses were not reachable from
  where this was written, so their state is taken from change 10. Render's
  build settings and plan are not in either repo; the docs give what the
  repo needs and say to confirm them in the dashboard.
- **Left as it was:** `api-reference/SUMMARY.md` still points at the
  sample "petstore" spec (step 7 of Still to do).
- **Undo:** `git checkout -- .` in the Documentation repo.

### Change 12: Delete account and change password

- **When:** 3 Dec 2026
- **Where:** backend repo, this repo (`feature/api-client`) and the
  `Documentation` repo. **Nothing committed.** Migration 008 was applied to
  Supabase on 3 Dec (see Checked).
- **Why:** Settings had a `handleDelete` that called Clerk's
  `user.delete()` but no button to reach it, and that call would have left
  every database row of the user's behind, keyed by a Clerk id that no
  longer exists. "Change password" did nothing.
- **Decision: `DELETE /api/me`, not a Clerk `user.deleted` webhook.** The
  route deletes the data as the signed-in user (row-level security's
  `requesting_user_id()`, no service role) and the app can show a real
  error and retry. A webhook would need a new public endpoint, Svix
  signature checks, a signing secret and a service-role delete, and only
  adds cover for users deleted by hand in the Clerk dashboard.
- **Decision: no backend route for passwords.** Clerk's
  `user.updatePassword()` does it; the backend never sees a password.

**Backend**

| File | Change |
|---|---|
| `db/migrations/008_delete_my_account.sql` | **New.** `delete_my_account()`: `SECURITY DEFINER`, acts only for `requesting_user_id()`, deletes the caller's rows in `journal_entries`, `daily_checkins`, `tool_sessions`, `handoff_requests`, `insights`, `onboarding_preferences`, `profiles`, `join_code_attempts`, `company_recruits`, `commanders` (cascades `company_commanders`), then `insight_state`; clears `created_by` on `companies` and `join_codes`. Returns the row count. Execute revoked from `public, anon`, granted to `authenticated` |
| `src/services/accountService.js` | **New.** `deleteMe`: refuses with 503 `ACCOUNT_DELETE_UNAVAILABLE` before touching data if there is no `CLERK_SECRET_KEY`; runs `delete_my_account()`; then deletes the Clerk user. Clerk 404 counts as done; any other Clerk failure is 502 `ACCOUNT_DELETE_INCOMPLETE` (safe to retry). Rejects any body key |
| `src/routes/me.js` | **New.** `DELETE /me`, `authenticate` only (recruits, commanders and unjoined users can all delete) |
| `src/lib/clerk.js` | `createClerkAdmin(config)`: Clerk Backend API client with `deleteUser`, or `null` without a secret key |
| `src/routes/index.js` | Registers the service (`account`) and `meRoutes`; `clerkAdmin` can be overridden in tests |
| `src/app.js` | Route list comment |
| `test/me.test.js` | **New.** 7 tests: happy path, Clerk 404, Clerk 500 → 502, database error stops before Clerk, no secret key → 503 with nothing deleted, `userId` in body → 400, no token → 401 |
| `.env.example` | `CLERK_SECRET_KEY` comment says `DELETE /api/me` needs it |

**This repo**

| File | Change |
|---|---|
| `src/app/settings.jsx` | **Delete account** button (outlined danger, under Log out) and a confirm sheet (no Figma frame; follows X2). Calls `DELETE /api/me` instead of `user.delete()`; on success cancels the reminder, signs out (errors ignored, the user is gone) and goes to `/`. A 404 from an older server shows "isn't available yet". **Change password** row now opens `/change-password` |
| `src/app/change-password.jsx` | **New** (no Figma frame; reuses the W1 layout like `forgot-password.jsx`). Current, new and confirm fields; checks the two match and differ from the current one; `user.updatePassword({ currentPassword, newPassword, signOutOfOtherSessions: true })`. Users without a password are only asked for the new one. Clerk errors go under the field named in `meta.paramName`, else a banner. Success screen says other devices were logged out |

**Documentation repo:** `settings-data-export-and-deletion.md` rewritten
(request, response, errors, order of deletion, why not a webhook, password
section); `whats-built.md` moves `DELETE /me` to Built (14 built, 13
planned); `errors.md` gains an Account table; `database.md` and
`changelog.md` say 009 is the next migration; `getting-started.md` says
`CLERK_SECRET_KEY` is needed for `DELETE /me`; `changelog.md` gains
"3 Dec 2026" with changes 12 and 13; `openapi.yaml` gains `DELETE /me`.

- **Checked:** backend `npm test`, 32 of 32 pass. `createClerkAdmin`
  builds a client with `users.deleteUser`. Both screens parse (Babel).
  `openapi.yaml` still parses. Table list for the function taken from the
  live database's columns, foreign keys and triggers (read-only).
- **Checked after applying 008:** `delete_my_account()` exists in the live
  database, is `SECURITY DEFINER` with `search_path=public`, executable by
  `authenticated` and not by `anon`. It does not appear in Supabase's
  migration list (applied outside `apply_migration`).
- **Not checked:** the function has not been called with real rows (the
  dry run was never run); the app was not bundled or run
  (`expo export` can't load the macOS `lightningcss` binary from where this
  was written). Nothing tried signed in.
- **Before it works on Render:** add `CLERK_SECRET_KEY` on Render and
  deploy the backend (migration 008 is already applied).
- **Undo:** delete the new files; `git checkout --` the changed ones in
  each repo. If 008 was applied: `drop function public.delete_my_account();`.

### Change 13: This log and a frontend section added to the Documentation repo

- **When:** 3 Dec 2026
- **Where:** the `Documentation` repo, and this file. **Nothing committed.**
- **Why:** the team documentation (GitBook) had only a backend space. The
  frontend's only doc, this log, lived in this repo alone.
- **How:** a new `frontend/` space in the Documentation repo, laid out like
  `backend/`:

| File | Change |
|---|---|
| `frontend/README.md` | **New.** What the app is built with, which branch has the API work, how to run it, where it runs (Expo Hosting, Render, Sentry) |
| `frontend/SUMMARY.md` | **New.** Table of contents for the space |
| `frontend/backend-hookup-log.md` | **New.** A copy of this file with a GitBook description and a note that this file is the source |
| `gitbook-docs.yaml` | Adds the `frontend` space next to `backend` |
| `backend/README.md` | Links to the new Frontend space |

- **Keeping them in step:** this file stays the source. After each new
  entry here, copy it to `frontend/backend-hookup-log.md` in the
  Documentation repo, keeping that file's description and note at the top.
- **Left as it was:** the frontend repo's own `README.md` (its
  `npm run -web` typo is fixed only in the Documentation copy, as
  `npm run web`).
- **Checked:** `gitbook-docs.yaml` still parses; the copy matches this file
  below its note.
- **Undo:** delete `frontend/` in the Documentation repo and
  `git checkout -- gitbook-docs.yaml backend/README.md` there (that also
  drops other uncommitted edits to `backend/README.md`, if any).

### Other things created

| What | Where | Notes |
|---|---|---|
| Migration board | [claude.ai artifact](https://claude.ai/artifact/CGZnfcSPk4uFmibPkb4epA) | 29 cards in 8 phases, updated after each change |
| `005_clerk_user_ids.sql`, `006_lock_clerk_foreign_tables.sql`, `007_join_codes.sql` | Backend repo, `db/migrations/` | Untracked, not committed |
| `dev_join_codes.sql` | Backend repo, `db/seeds/` | Sample companies and codes. Untracked |
| This log | `docs/backend-hookup/README.md` in this repo | Committed on `feature/api-client`; later entries not committed |
| Copy of this log | `frontend/backend-hookup-log.md` in the Documentation repo | Change 13. Not committed |
| Expo project and web previews | [expo.dev](https://expo.dev/accounts/dscc-mental-health/projects/dscc-mental-health) | Change 10 |


## Found but not changed

These were seen along the way. Nothing was done about them.

1. **The repo's migrations don't match the database's history.** Supabase
   records only four migrations: `add_rls_policies_core_tables` (22 Aug),
   `clerk_user_ids`, `lock_clerk_foreign_tables` and `join_codes` (14 Nov). Files 001–004
   were run by hand. `journal_entries`, `onboarding_preferences` and the
   three Clerk foreign tables exist in the database but in no migration
   file. Migrations 005 and 006 skip those where they don't exist, so they
   also run on a database built only from the files.

2. **Supabase security advisor warnings,** all present before change 2:
   - 4 `SECURITY DEFINER` functions callable without signing in:
     `assign_creator_as_commander`, `flag_enabled`, `is_commander`,
     `is_company_commander`.
   - 2 functions with no fixed `search_path`: `sg_today`, `insight_backoff`.
   - `insight_state` has row-level security on and no policies (intended:
     only the service role uses it).
   - Leaked-password protection is off in Supabase Auth (irrelevant now
     that Supabase logins are retired).

3. **Clerk organization leftovers.** The test account was a member of the
   "Jaguar" organization with the role `org:recuit` (the key has a typo).
   Recruits should not be organization members. The connector can't remove
   a membership, so this is a dashboard job. "Membership required" is
   already off (it caused a `session_exists` login loop on 6 Oct).

4. **`npm audit` reports 3 vulnerabilities in the backend** (1 moderate,
   1 high, 1 critical), in Express's own dependencies: `body-parser`,
   `proxy-addr`, `qs`. They were there before `@clerk/backend` was added.
   `npm audit fix` is offered for all three.

5. **Supabase Auth is still switched on,** with one user in `auth.users`.
   Nothing uses it any more. Its tokens would still pass the database
   rules (their `sub` is read as text), though the API now refuses them.

6. **Open CORS.** `app.use(cors())` allows every origin. Tighten to an
   allowlist before real users (board, phase 7).

7. **A teammate's new check-ins and journal routes don't fit the Clerk
   switch.** Pushed to the backend's `main` on 14 Nov, after change 2:
   - `src/routes/checkinsJournal.js` (484 lines: `/moods`, `/checkins`,
     `/journal`, AI prompts and follow-ups). It verifies users with
     `supabase.auth.getUser` and a Supabase `app_metadata.role`, so it
     refuses every Clerk token. It is **not mounted**, so nothing is broken
     today. It needs `@anthropic-ai/sdk`, which isn't in `package.json`.
   - `db/migrations/001_checkins_journal.sql`. A second file numbered 001.
     It expects a table called `checkins` (the database has
     `daily_checkins`), creates `ai_usage_log` with a `uuid` user id that
     references `auth.users`, and writes policies with `auth.uid()`. It has
     **not been run** on the database.
   - To fit: use the shared `authenticate` middleware (it sets
     `req.auth.userId` and `req.db`), `text` user ids with
     `requesting_user_id()`, and `requireRecruit` for "recruits only".
   This is the board's phase 5 (saving check-ins and journal entries), so
   agree who builds it before anyone duplicates it.

## Still to do

In order:

1. **Restore the Supabase project** (Jovan): Supabase dashboard → DSCC →
   Restore project. It pauses again after about a week with no database
   activity on the free plan.
2. **Sign in on the web preview and use the API** (Jovan):
   `https://steady-dscc--5rbda2v1sc.expo.app` (latest preview), log in, open Support, then
   Settings → Your platoon and enter `BRAVO-P3-S2-7K2Q`. A failure here
   points at Render's Supabase variables.
3. **Merge `feature/api-client` into `main`** in this repo: `main` does not
   build until then (change 10).
4. **Rotate the Supabase secret key** (Jovan), if not done yet: see the
   incident note in change 6. Put the new value in
   `SUPABASE_SERVICE_ROLE_KEY`.
5. **Remove the test account from the "Jaguar" organization** in the Clerk
   dashboard.
6. **Try joining in the app** (Jovan): backend running, Settings → Your
   platoon, enter `BRAVO-P3-S2-7K2Q`. Expect "✓ Bravo Company · Platoon 3 ·
   Section 2 found", then Join, then the Your platoon screen. Also try a
   wrong code, and Leave.
7. **Review, commit and push the Documentation repo** (changes 9, 11, 12 and 13),
   then add `api-reference/openapi.yaml` as a specification in GitBook.
8. **Talk to the teammate building check-ins and journal** (item 7 under
   Found but not changed) before more is built on Supabase logins.
9. **Account deletion (change 12):** add `CLERK_SECRET_KEY` on Render
   (migration 008 is applied), then with a throwaway account try
   Settings → Change password and Settings → Delete account, and check its
   rows are gone in Supabase.
10. Continue with the board: tools from the API, then milestones and BMT
   dates from events (phase 3). Both now work for a joined account.

## How this log is kept

- Every change to Clerk, Supabase, or the hookup code in either repo gets a
  numbered entry under [Change log](#change-log): when, where, how, why,
  before and after, how it was checked, and how to undo it.
- [Where things stand](#where-things-stand) and
  [Still to do](#still-to-do) are updated in the same edit.
- After each edit, copy this file to `frontend/backend-hookup-log.md` in
  the Documentation repo, below that file's description and note (change 13).
- Read-only checks are not listed one by one. What they found goes under
  [Found but not changed](#found-but-not-changed).
