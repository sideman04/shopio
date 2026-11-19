import { Breadcrumbs, PageHeader } from '@/components/ui'
import LegalDocumentContent from './LegalDocumentContent'
import termsAndConditions from './content/terms-and-conditions.md?raw'

export default function TermsPage() {
  return (
    <>
      <PageHeader
        variant="storefront"
        title="Terms and Conditions"
        description="Terms governing access to and use of the Ragize marketplace."
        breadcrumbs={<Breadcrumbs items={[{ label: 'Terms and Conditions' }]} />}
      />

      <div className="container-page py-10 sm:py-12">
        <div className="mx-auto max-w-3xl">
          <LegalDocumentContent markdown={termsAndConditions} />
        </div>
      </div>
    </>
  )
}
