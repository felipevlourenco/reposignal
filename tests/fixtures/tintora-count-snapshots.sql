-- Sample snapshots for the last seven completed UTC days.
-- Open the felipevlourenco overview once before running this on a disposable database.
DO $$
BEGIN
  IF right(current_database(), 5) <> '_test' THEN
    RAISE EXCEPTION 'Use a disposable database with a name ending in _test';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM repositories AS repo
    JOIN github_accounts AS account ON account.id = repo.account_id
    WHERE lower(account.login) = 'felipevlourenco' AND lower(repo.name) = 'tintora'
  ) THEN
    RAISE EXCEPTION 'Look up felipevlourenco first so Tintora is in the repository catalog';
  END IF;
END $$;

WITH sample(days_ago, stars, forks) AS (
  VALUES (8, 10, 4), (7, 12, 4), (3, 12, 4), (2, 12, 4), (1, 13, 4)
), observations AS (
  SELECT (now() AT TIME ZONE 'UTC')::date - days_ago AS day, stars, forks
  FROM sample
)
INSERT INTO repo_daily_snapshots (repository_id, day, observed_at, stars, forks)
SELECT repo.id, observations.day, observations.day::timestamp AT TIME ZONE 'UTC',
       observations.stars, observations.forks
FROM repositories AS repo
JOIN github_accounts AS account ON account.id = repo.account_id
CROSS JOIN observations
WHERE lower(account.login) = 'felipevlourenco' AND lower(repo.name) = 'tintora'
  AND repo.public_available
ON CONFLICT DO NOTHING;
