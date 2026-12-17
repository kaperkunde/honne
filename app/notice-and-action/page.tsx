import { LegalPage, legalMetadata } from "@/components/legal-page"

export const dynamic = "force-dynamic"
export const metadata = legalMetadata("/notice-and-action")

export default function Page() {
  return <LegalPage path="/notice-and-action" />
}
