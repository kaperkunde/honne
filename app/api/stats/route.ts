import { handleBeacon } from "@/lib/stats/beacon"

export const dynamic = "force-dynamic"

/** The page-view beacon. Only templates and counted events get through. */
export const POST = handleBeacon
