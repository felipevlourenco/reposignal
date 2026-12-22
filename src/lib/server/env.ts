import { z } from "zod";

type DatabaseVariable = "DATABASE_URL" | "DATABASE_MIGRATION_URL" | "TEST_DATABASE_URL";

const postgresUrl = z.url({ protocol: /^postgres(?:ql)?$/ });

export function readDatabaseUrl(variable: DatabaseVariable): string {
  const result = postgresUrl.safeParse(process.env[variable]);

  if (!result.success) {
    throw new Error(`${variable} must be a PostgreSQL connection URL.`);
  }

  return result.data;
}
