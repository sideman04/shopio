import type { Category, CategoryDetail, Paginated } from '@/types'
import { useCatalogStore } from '@/context/catalogStore'
import { ApiError, api } from './apiClient'
import { mapCategory, paginate } from './mappers'

/** Category service — `/categories` and `/categories/{slug}`. */

export interface CategoryQuery {
  q?: string
  status?: Category['status']
  /** Omit or pass null for roots; an id loads only that category's children. */
  parentId?: number | null
  page?: number
  pageSize?: number
}

function remember(categories: Category[]) {
  const state = useCatalogStore.getState()
  const byId = new Map(state.categories.map((category) => [category.id, category]))
  categories.forEach((category) => byId.set(category.id, { ...byId.get(category.id), ...category }))
  state.setCategories(Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder))
}

export async function listCategories(query: CategoryQuery = {}): Promise<Paginated<Category>> {
  const { page = 1, pageSize = 500, status, q, parentId } = query
  const state = useCatalogStore.getState()
  state.setCategoryLoadState('loading')
  try {
    const response = await api.get<Record<string, unknown>[]>('/categories', {
      anonymous: true,
      query: { parent_id: parentId },
    })
    let items = (response.data ?? []).map(mapCategory)

    remember(items)

    if (status) items = items.filter((category) => category.status === status)
    if (q) {
      const needle = q.toLowerCase()
      items = items.filter((category) => category.name.toLowerCase().includes(needle))
    }

    items = items.sort((a, b) => a.sortOrder - b.sortOrder)
    const total = items.length
    const start = (page - 1) * pageSize
    state.setCategoryLoadState('ready')
    return {
      items: items.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    }
  } catch (error) {
    state.setCategoryLoadState('error', error instanceof Error ? error.message : 'Categories could not be loaded.')
    throw error
  }
}

export async function getCategory(path: string): Promise<CategoryDetail> {
  const encodedPath = path.split('/').map((part) => encodeURIComponent(part)).join('/')
  const response = await api.get<Record<string, unknown>>(`/categories/${encodedPath}`, {
    anonymous: true,
  })
  if (!response.data || typeof response.data !== 'object') {
    throw new ApiError('The requested category does not exist.', 404)
  }
  const detail: CategoryDetail = {
    ...mapCategory(response.data),
    children: Array.isArray(response.data.children)
      ? response.data.children.map((row) => mapCategory(row as Record<string, unknown>))
      : [],
    breadcrumb: Array.isArray(response.data.breadcrumb)
      ? response.data.breadcrumb.map((row) => mapCategory(row as Record<string, unknown>))
      : [],
  }
  remember([...detail.breadcrumb, detail, ...detail.children])
  return detail
}

/** Active product counts keyed by category slug, from loaded catalogue data. */
export function countByCategory(): Record<string, number> {
  const counts: Record<string, number> = {}
  const { products, categories } = useCatalogStore.getState()
  const authoritative = new Set<string>()

  categories.forEach((category) => {
    if (category.productCount !== undefined) {
      counts[category.slug] = category.productCount
      authoritative.add(category.slug)
    }
  })

  products
    .filter((product) => product.status === 'active')
    .forEach((product) => {
      if (!product.categorySlug) return
      if (authoritative.has(product.categorySlug)) return
      if (counts[product.categorySlug] === undefined) counts[product.categorySlug] = 0
      counts[product.categorySlug] += 1
    })

  return counts
}
