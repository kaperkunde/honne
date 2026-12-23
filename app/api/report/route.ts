import { reportStatus, takeReport } from "@/lib/problems/route"

export const dynamic = "force-dynamic"

/** GET: is reporting on, and is the person signed in. */
export const GET = reportStatus

/** POST { text, email?, page? }: "Report a problem", passed on to Kaido. Never logged. */
export const POST = takeReport
