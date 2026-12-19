// Vercel's build step (see "buildCommand" in vercel.json).
//
// A production build updates the database first, so new code never goes live
// against an old schema. If the migration fails the build fails, and the version
// already online stays up. Preview builds never touch the database.
import { execSync } from "node:child_process";

const env = { ...process.env };
// Migrations need a direct connection. Vercel's Neon integration supplies one
// under this name; a manually set DIRECT_DATABASE_URL wins.
env.DIRECT_DATABASE_URL ||= env.DATABASE_URL_UNPOOLED || env.DATABASE_URL;

const run = (command) => execSync(command, { stdio: "inherit", env });

if (env.VERCEL_ENV === "production") {
  if (!env.DATABASE_URL) {
    console.error("No DATABASE_URL: connect a Postgres database to this Vercel project, then redeploy.");
    process.exit(1);
  }
  run("npx prisma migrate deploy");
}
run("npx next build");
