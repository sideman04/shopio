import { ArrowRight, Scale, Trash2 } from 'lucide-react'
import { useCompareStore } from '@/context/compareStore'
import { Breadcrumbs, Button, EmptyState, SmartImage, Table, TBody, TD, TH, THead, TR } from '@/components/ui'
import { formatCurrency } from '@/lib/utils'

export default function ComparePage() {
  const products = useCompareStore((state) => state.products)
  const remove = useCompareStore((state) => state.remove)
  const clear = useCompareStore((state) => state.clear)

  if (products.length === 0) {
    return <div className="container-page py-12"><Breadcrumbs items={[{ label: 'Compare' }]} /><EmptyState icon={<Scale className="h-5 w-5" />} title="No products selected" description="Add up to four products from the catalogue to compare them." action={{ label: 'Browse products', to: '/shop' }} /></div>
  }

  return (
    <div className="container-page py-8 sm:py-12">
      <Breadcrumbs items={[{ label: 'Compare' }]} />
      <div className="mt-5 flex items-center justify-between gap-4">
        <div><p className="text-xs font-semibold uppercase text-ink-500">Product comparison</p><h1 className="mt-1 text-2xl font-bold">Compare products</h1></div>
        <Button variant="outline" onClick={clear}><Trash2 className="h-4 w-4" /> Clear</Button>
      </div>

      <div className="mt-6 overflow-x-auto rounded-card border border-ink-200 bg-white">
        <Table>
          <THead><TR><TH>Feature</TH>{products.map((product) => <TH key={product.id}>{product.name}</TH>)}</TR></THead>
          <TBody>
            <TR><TD><strong>Product</strong></TD>{products.map((product) => <TD key={product.id}><SmartImage src={product.primaryImage ?? undefined} alt={product.name} /><p className="mt-3 font-semibold">{product.name}</p><Button size="sm" variant="outline" to={`/product/${product.slug}`} className="mt-3">View <ArrowRight className="h-3.5 w-3.5" /></Button></TD>)}</TR>
            <TR><TD><strong>Price</strong></TD>{products.map((product) => <TD key={product.id}>{formatCurrency(product.minPrice ?? 0)}</TD>)}</TR>
            <TR><TD><strong>Brand</strong></TD>{products.map((product) => <TD key={product.id}>{product.brand ?? 'Not specified'}</TD>)}</TR>
            <TR><TD><strong>Rating</strong></TD>{products.map((product) => <TD key={product.id}>{product.rating.toFixed(1)} ({product.reviewCount})</TD>)}</TR>
            <TR><TD><strong>Availability</strong></TD>{products.map((product) => <TD key={product.id}>{(product.availableStock ?? 0) > 0 ? 'In stock' : 'Unavailable'}</TD>)}</TR>
            <TR><TD><strong>Seller</strong></TD>{products.map((product) => <TD key={product.id}>{product.sellerName ?? 'RAGIZE seller'}</TD>)}</TR>
            <TR><TD><strong>Category</strong></TD>{products.map((product) => <TD key={product.id}>{product.categoryName ?? 'Not specified'}</TD>)}</TR>
            <TR><TD><strong>Condition</strong></TD>{products.map((product) => <TD key={product.id}>{product.conditionType}</TD>)}</TR>
            <TR><TD></TD>{products.map((product) => <TD key={product.id}><Button size="sm" variant="ghost" onClick={() => remove(product.id)}>Remove</Button></TD>)}</TR>
          </TBody>
        </Table>
      </div>
    </div>
  )
}
