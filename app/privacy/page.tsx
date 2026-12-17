import { LegalPage, legalMetadata } from "@/components/legal-page"

export const dynamic = "force-dynamic"
export const metadata = legalMetadata("/privacy")

export default function Page() {
  return <LegalPage path="/privacy" />
}
