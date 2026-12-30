# Networths Academy Blog — activate in Lovable

The feature branch implements the public blog and admin workspace. Lovable owns the database schema and generated types. Before merging/publishing, use Lovable's managed database workflow on a preview database to create the following schema. **Do not reapply older migrations or modify existing academy data.**

Reference contract (execute through Lovable's managed migration workflow, not via an unrelated database):

```sql
create table public.academy_blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (length(slug) <= 220 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) between 3 and 180),
  category text not null check (category in (
    'Programmes & Enrolment', 'Education & Professional Development',
    'Student Achievements & Impact', 'Thought Leadership',
    'Learning Opportunities & Academy Updates'
  )),
  excerpt text not null default '' check (length(excerpt) <= 400),
  body text not null default '' check (length(body) <= 60000),
  cover_url text not null default '' check (length(cover_url) <= 2048 and (cover_url = '' or cover_url ~ '^https://[^[:space:]]+$')),
  cover_alt text not null default '' check (length(cover_alt) <= 200),
  author_name text not null default 'Networths Academy' check (length(trim(author_name)) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'published' or (length(trim(excerpt)) > 0 and length(trim(body)) > 0)),
  check (cover_url = '' or length(trim(cover_alt)) > 0)
);
create index academy_blog_public_order on public.academy_blog_posts (published_at desc, id) where status = 'published';
create index academy_blog_admin_order on public.academy_blog_posts (updated_at desc);

create function public.academy_blog_set_timestamps() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'INSERT' then
    new.created_at := now();
    new.published_at := case when new.status = 'published' then now() else null end;
  else
    new.created_at := old.created_at;
    new.slug := old.slug;
    new.published_at := case
      when new.status = 'draft' then null
      when old.status = 'published' then old.published_at
      else now() end;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
create trigger academy_blog_timestamps before insert or update on public.academy_blog_posts
for each row execute function public.academy_blog_set_timestamps();
alter table public.academy_blog_posts enable row level security;
revoke all on public.academy_blog_posts from public, anon, authenticated;
grant select on public.academy_blog_posts to anon, authenticated;
grant insert (slug,title,category,excerpt,body,cover_url,cover_alt,author_name,status),
  update (title,category,excerpt,body,cover_url,cover_alt,author_name,status),
  delete on public.academy_blog_posts to authenticated;
create policy blog_public_read on public.academy_blog_posts for select to anon, authenticated
using (status = 'published');
create policy blog_admin_read on public.academy_blog_posts for select to authenticated
using (public.has_role(auth.uid(), 'admin'));
create policy blog_admin_insert on public.academy_blog_posts for insert to authenticated
with check (public.has_role(auth.uid(), 'admin'));
create policy blog_admin_update on public.academy_blog_posts for update to authenticated
using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
create policy blog_admin_delete on public.academy_blog_posts for delete to authenticated
using (public.has_role(auth.uid(), 'admin'));
```

Only articles intended for the public belong in this table. The optional cover image uses a public HTTPS URL; there is no image-upload service in this version. Article content is rendered as escaped plain text with paragraph spacing. Slugs are stable across edits. The lists display the most recent 1,000 posts; add pagination if the catalogue grows beyond that.

## Acceptance checks before release

1. Sign into a preview as an existing verified administrator. Open Blog in the dashboard, create and save a draft, refresh, then edit it. Confirm the draft is absent from a signed-out blog page and direct URL.
2. Publish the article. Verify public listing, category/search, article page, cover image, metadata and course CTA. Edit its title and confirm the existing article URL still works.
3. Unpublish and verify the public listing and direct URL no longer expose it. Publish again, then permanently delete it with confirmation.
4. Sign in as a learner and instructor and confirm admin route and direct mutation requests fail. Verify anonymous direct database reads return published rows only, and anonymous writes fail.
5. In two admin tabs save conflicting edits; the stale revision must fail without losing the newer version.
6. Verify public navigation and admin sidebar on mobile, no article body HTML executes, and existing learner courses/certificates still work.

Use Lovable to regenerate database types and route tree through the regular build. Do not hand edit generated files. Apply to the live environment only after preview checks.

## Verification on the feature branch

- Production Vite build succeeded with the existing package manifest.
- Blog validation, admin editor interaction and routing tests passed (14 tests across 3 files).
- Reference SQL passed isolated PostgreSQL/PGlite checks with test auth roles: draft privacy, publish validation, admin-only create/update/delete, stable slugs, unpublish and deletion.
- Hosted Lovable database changes and browser acceptance are not yet complete.
- The existing learner video TypeScript error and older essay-grading message assertion remain outside the scope of this change. No learner functionality was modified.
