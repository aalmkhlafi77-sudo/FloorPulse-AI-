export type AssetLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface AssetProgressSnapshot {
  total: number;
  loaded: number;
  failed: string[];
  isComplete: boolean;
}

interface CacheEntry {
  url: string;
  label: string;
  status: AssetLoadStatus;
  image: HTMLImageElement | null;
  error: string | null;
}

const DEFAULT_MAX_CONCURRENT = 4;
const MAX_CACHE_ENTRIES = 64;

/**
 * Coordinates image preloading, decoding (`img.decode()`), bounded parallel fetches,
 * LRU reuse, progress tracking, and retry handling for the 3D Roll Gallery.
 */
export class MaterialAssetManager {
  private cache = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<HTMLImageElement | null>>();
  private activeCount = 0;
  private queue: Array<() => void> = [];

  get(url: string): HTMLImageElement | null {
    const entry = this.cache.get(url);
    if (!entry || entry.status !== 'ready') return null;
    // Touch LRU order
    this.cache.delete(url);
    this.cache.set(url, entry);
    return entry.image;
  }

  getStatus(url: string): AssetLoadStatus {
    return this.cache.get(url)?.status ?? 'idle';
  }

  hasReady(url: string): boolean {
    return this.cache.get(url)?.status === 'ready' && this.cache.get(url)?.image !== null;
  }

  invalidate(url: string): void {
    this.cache.delete(url);
    this.inflight.delete(url);
  }

  private evictIfNeeded(): void {
    while (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      this.cache.delete(oldestKey);
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.activeCount++;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.activeCount--;
            const next = this.queue.shift();
            if (next) next();
          });
      };
      if (this.activeCount < DEFAULT_MAX_CONCURRENT) {
        run();
      } else {
        this.queue.push(run);
      }
    });
  }

  loadOne(url: string, label?: string, forceRetry = false): Promise<HTMLImageElement | null> {
    const displayLabel = label ?? url.split('/').pop() ?? 'ملف خامة';
    if (forceRetry) {
      this.cache.delete(url);
    } else {
      const existing = this.cache.get(url);
      if (existing && existing.status === 'ready' && existing.image) {
        return Promise.resolve(existing.image);
      }
      const pending = this.inflight.get(url);
      if (pending) return pending;
    }

    this.cache.set(url, {
      url,
      label: displayLabel,
      status: 'loading',
      image: null,
      error: null,
    });
    this.evictIfNeeded();

    const promise = this.enqueue<HTMLImageElement | null>(async () => {
      if (typeof Image === 'undefined') {
        this.cache.set(url, {
          url,
          label: displayLabel,
          status: 'error',
          image: null,
          error: 'بيئة المتصفح لا تدعم تحميل الصور.',
        });
        return null;
      }

      const img = new Image();
      img.decoding = 'async';
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }

      const loaded = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        img.src = url;
        if (img.complete && img.naturalWidth > 0) finish(true);
      });

      if (!loaded || img.naturalWidth === 0) {
        this.cache.set(url, {
          url,
          label: displayLabel,
          status: 'error',
          image: null,
          error: `تعذّر تحميل الملف: ${displayLabel}`,
        });
        return null;
      }

      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Some data URLs/environments still draw cleanly once onload fired
        }
      }

      this.cache.set(url, {
        url,
        label: displayLabel,
        status: 'ready',
        image: img,
        error: null,
      });
      this.evictIfNeeded();
      return img;
    }).finally(() => {
      this.inflight.delete(url);
    });

    this.inflight.set(url, promise);
    return promise;
  }

  async loadBatch(
    items: Array<{ url: string; label: string }>,
    options?: {
      forceRetryUrls?: string[];
      onProgress?: (progress: AssetProgressSnapshot) => void;
      isCancelled?: () => boolean;
    },
  ): Promise<{ images: Map<string, HTMLImageElement | null>; failedLabels: string[] }> {
    const unique = new Map<string, string>();
    for (const item of items) {
      if (item.url && !unique.has(item.url)) {
        unique.set(item.url, item.label);
      }
    }
    const entries = Array.from(unique.entries());
    const forceSet = new Set(options?.forceRetryUrls ?? []);
    const images = new Map<string, HTMLImageElement | null>();
    const failedLabels: string[] = [];

    let loaded = 0;
    const total = entries.length;
    options?.onProgress?.({
      total,
      loaded: 0,
      failed: [],
      isComplete: total === 0,
    });

    await Promise.all(
      entries.map(async ([url, label]) => {
        const img = await this.loadOne(url, label, forceSet.has(url));
        if (options?.isCancelled?.()) return;
        loaded++;
        images.set(url, img);
        if (!img) failedLabels.push(label);
        options?.onProgress?.({
          total,
          loaded,
          failed: [...failedLabels],
          isComplete: loaded >= total,
        });
      }),
    );

    return { images, failedLabels };
  }

  clear(): void {
    this.cache.clear();
    this.inflight.clear();
    this.queue = [];
  }
}

export const sharedGalleryAssetManager = new MaterialAssetManager();
