-- Sample current/prior seven-day star, fork, and release-download observations.
-- Look up felipevlourenco before running this on a fresh disposable database.
BEGIN;

DO $$
BEGIN
  IF right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Use a disposable database with a name ending in _test';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM repositories AS repo
    JOIN github_accounts AS account ON account.id = repo.account_id
    WHERE lower(account.login) = 'felipevlourenco' AND lower(repo.name) = 'tintora'
      AND repo.public_available
  ) THEN
    RAISE EXCEPTION 'Look up felipevlourenco first so Tintora is in the public repository catalog';
  END IF;
END $$;

SELECT repo.id AS tintora_id FROM repositories AS repo
JOIN github_accounts AS account ON account.id = repo.account_id
WHERE lower(account.login) = 'felipevlourenco' AND lower(repo.name) = 'tintora'
  AND repo.public_available
\gset

INSERT INTO releases (id, repository_id, tag, published_at, html_url, is_prerelease)
VALUES (97000000001, :tintora_id, 'sample-v1', now() - interval '20 days',
        'https://github.com/felipevlourenco/tintora/releases', false);
INSERT INTO release_assets (id, release_id, filename)
VALUES (97000000002, 97000000001, 'sample-tintora.zip');

CREATE TEMP TABLE sample_observations ON COMMIT DROP AS
SELECT (now() AT TIME ZONE 'UTC')::date - days_ago AS day, downloads, stars, forks
FROM (VALUES (15, 100, 8, 3), (14, 102, 9, 3), (9, 107, 9, 3), (8, 110, 10, 4),
             (7, 115, 12, 4), (4, 122, 12, 4), (3, 122, 12, 4), (2, 130, 12, 4),
             (1, 135, 13, 4)) AS sample(days_ago, downloads, stars, forks);

INSERT INTO release_scans (repository_id, day, observed_at)
SELECT :tintora_id, day, day::timestamp AT TIME ZONE 'UTC' FROM sample_observations;
INSERT INTO release_scan_versions (repository_id, day, release_id)
SELECT :tintora_id, day, 97000000001 FROM sample_observations;
INSERT INTO release_asset_snapshots (repository_id, day, asset_id, downloads)
SELECT :tintora_id, day, 97000000002, downloads FROM sample_observations;
INSERT INTO repo_daily_snapshots (repository_id, day, observed_at, stars, forks)
SELECT :tintora_id, day, day::timestamp AT TIME ZONE 'UTC', stars, forks FROM sample_observations;

COMMIT;
