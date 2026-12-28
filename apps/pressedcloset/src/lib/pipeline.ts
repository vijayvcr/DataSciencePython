import type { Item, TagResult } from '../types'
import { signRef } from './cloud'
import { IRON_PROMPT, mockImageEdit, mockTagging } from './providers'
import { callAi, FunctionError } from './supabase'

export interface PipelineHost {
  useCloud: boolean
  flush: () => Promise<void>
  patchItem: (id: string, patch: Partial<Item>) => void
  recordUsage: (kind: 'iron' | 'tag', provider: string, cost?: number) => boolean
}

export async function processItem(host: PipelineHost, item: Item, options: { retag: boolean }) {
  const { patchItem } = host
  patchItem(item.id, { processing_status: 'processing', processing_error: null })
  try {
    let processed: string | null = null
    if (host.useCloud) {
      await host.flush()
      const result = await callAi<{ provider: string; processed_image_url?: string; cost_usd?: number }>('iron', { item_id: item.id })
      if (result.processed_image_url) {
        processed = await signRef(result.processed_image_url)
        host.recordUsage('iron', result.provider, result.cost_usd)
      }
    }
    if (!processed) {
      if (!host.recordUsage('iron', 'mock')) throw new Error('Hourly demo limit reached. Try again later.')
      processed = await mockImageEdit.iron(item.original_image_url, IRON_PROMPT)
    }

    let tagPatch: Partial<Item> = {}
    if (options.retag) {
      try {
        let tags: TagResult | undefined
        if (host.useCloud) {
          const result = await callAi<{ provider: string; tags?: TagResult & { name: string }; cost_usd?: number }>('tag', { item_id: item.id })
          if (result.tags) {
            tags = result.tags
            tagPatch = { name: result.tags.name }
            host.recordUsage('tag', result.provider, result.cost_usd)
          }
        }
        if (!tags && host.recordUsage('tag', 'mock')) tags = await mockTagging.tag(processed, item.name)
        if (tags) tagPatch = { ...tagPatch, ...tags, material: tags.fabric }
      } catch (error) {
        if (error instanceof FunctionError && error.status === 422) throw error
        patchItem(item.id, { processed_image_url: processed, processing_status: 'done', keep_original: false, processing_error: 'Image is ready, but auto-tagging failed. Fill in the tags on the item page.' })
        return
      }
    }
    patchItem(item.id, { ...tagPatch, processed_image_url: processed, processing_status: 'done', processing_error: null, keep_original: false })
  } catch (error) {
    patchItem(item.id, { processing_status: 'failed', processing_error: error instanceof Error ? error.message : 'Processing failed' })
  }
}

/** Runs tasks with limited concurrency so a batch upload does not flood the provider. */
export async function runPool<T>(values: T[], limit: number, task: (value: T) => Promise<void>) {
  const queue = [...values]
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await task(queue.shift()!)
  }))
}
