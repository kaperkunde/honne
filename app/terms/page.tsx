import { LegalPage, legalMetadata } from "@/components/legal-page"

export const dynamic = "force-dynamic"
export const metadata = legalMetadata("/terms")

export default function Page() {
  return <LegalPage path="/terms" />
}
