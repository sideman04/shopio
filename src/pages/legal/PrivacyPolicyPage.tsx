import { Breadcrumbs, PageHeader } from '@/components/ui'
import LegalDocumentContent from './LegalDocumentContent'
import privacyPolicy from './content/privacy-policy.md?raw'

export default function PrivacyPolicyPage() {
  return (
    <>
      <PageHeader
        variant="storefront"
        title="Privacy policy"
        description="How Ragize collects, uses, shares, and protects your personal information."
        breadcrumbs={<Breadcrumbs items={[{ label: 'Privacy policy' }]} />}
      />

      <div className="container-page py-10 sm:py-12">
        <div className="mx-auto max-w-3xl">
          <LegalDocumentContent markdown={privacyPolicy} />
        </div>
      </div>
    </>
  )
}
