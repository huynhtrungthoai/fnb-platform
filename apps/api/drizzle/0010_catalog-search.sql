-- Accent-free search over bilingual names (11, 40 section 4.1).
-- Both extensions ship with PostgreSQL contrib and are available on Neon.
CREATE EXTENSION IF NOT EXISTS "unaccent";
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS "pg_trgm";
--> statement-breakpoint
-- unaccent() is only STABLE (its dictionary could change); naming the dictionary makes this
-- wrapper safe to mark IMMUTABLE, which a generated column requires. Maps "đ" to "d" too.
CREATE FUNCTION "fnb_unaccent"(value text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, value) $$;
--> statement-breakpoint
-- Search text of a `{ vi, en? }` name: both languages, lower-case, without accents.
CREATE FUNCTION "fnb_search_text"(name jsonb) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT lower(public.fnb_unaccent(concat_ws(' ', name ->> 'vi', name ->> 'en'))) $$;
