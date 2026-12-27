CREATE TABLE releases (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  release_date           timestamptz(3) NOT NULL,
  additional_info        text,
  prs_merged             boolean NOT NULL DEFAULT false,
  changelog_updated      boolean NOT NULL DEFAULT false,
  tests_passing          boolean NOT NULL DEFAULT false,
  github_release_created boolean NOT NULL DEFAULT false,
  deployed_to_demo       boolean NOT NULL DEFAULT false,
  tested_in_demo         boolean NOT NULL DEFAULT false,
  deployed_to_production boolean NOT NULL DEFAULT false,
  created_at             timestamptz(3) NOT NULL DEFAULT now(),
  updated_at             timestamptz(3) NOT NULL DEFAULT now(),
  deleted_at             timestamptz(3)
);

CREATE INDEX releases_active_by_date_idx
  ON releases (release_date DESC, id DESC)
  WHERE deleted_at IS NULL;

-- Supabase exposes the public schema over its own REST API. Row level security
-- with no policies closes that door; this server connects as the table owner.
ALTER TABLE releases ENABLE ROW LEVEL SECURITY;
