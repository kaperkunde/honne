import { LegalPage, legalMetadata } from "@/components/legal-page"

export const dynamic = "force-dynamic"
export const metadata = legalMetadata("/subprocessors")

export default function Page() {
  return <LegalPage path="/subprocessors" />
}
