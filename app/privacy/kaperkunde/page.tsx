import { LegalPage, legalMetadata } from "@/components/legal-page"

export const dynamic = "force-dynamic"
export const metadata = legalMetadata("/privacy/kaperkunde")

export default function Page() {
  return <LegalPage path="/privacy/kaperkunde" />
}
