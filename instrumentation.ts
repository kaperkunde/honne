export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return

  const { runBootChecks, secretProblem } = await import("@kaperkunde/security")
  const { getLegalDocsProblem } = await import("@kaperkunde/legal/server")
  const { legalSite, legalDocsOptions } = await import("@/lib/legal/docs")

  await runBootChecks([
    () =>
      secretProblem("HONNE_AUTH_SECRET", process.env.HONNE_AUTH_SECRET, {
        placeholders: ["change-me-to-32-random-bytes-hex"],
        minLength: 32,
      }),
    () =>
      process.env.HONNE_SITE_URL
        ? null
        : "HONNE_SITE_URL is not set (links in emails and share images need it).",
    () => getLegalDocsProblem({ docs: legalSite.docs, ...legalDocsOptions() }),
  ])

  // Scheduled jobs run in this process; JobRun makes each run happen once.
  const [{ startScheduler }, cron, { jobs, jobRunStore }] = await Promise.all([
    import("@kaperkunde/next-kit/scheduler"),
    import("node-cron"),
    import("@/lib/jobs"),
  ])
  startScheduler(jobs, jobRunStore, cron.default)
}
