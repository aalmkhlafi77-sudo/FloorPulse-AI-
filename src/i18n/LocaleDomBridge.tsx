import { useEffect } from 'react';
import { useI18n } from './I18nContext';
import { AppLocale, trText } from './translations';

const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT', 'SVG']);
const ARABIC_RE = /[\u0600-\u06FF]/;

interface TextRecord {
  ar: string;
  last: string;
}

type AttrRecords = Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], TextRecord>>;

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.hasAttribute('data-no-translate')) return true;
    if (curr.getAttribute('data-testid') === 'locale-switcher') return true;
    curr = curr.parentElement;
  }
  return false;
}

function translatePreservingWhitespace(locale: AppLocale, raw: string): string {
  if (locale === 'ar' || !ARABIC_RE.test(raw)) return raw;
  const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return raw;
  const [, lead, core, trail] = match;
  if (!core) return raw;
  const translated = trText(locale, core);
  if (translated === core) return raw;
  return `${lead}${translated}${trail}`;
}

/**
 * Lossless DOM translation bridge that keeps Arabic source strings in WeakMaps,
 * translates static UI text nodes and placeholder/title/aria-label attributes
 * in place for EN/TR without remounting WebGL/Canvas or mutating React state,
 * and restores the exact original Arabic text when switching back to AR.
 */
export function LocaleDomBridge() {
  const { locale } = useI18n();

  useEffect(() => {
    const root = document.body;
    if (!root) return;

    const textRecords = (window as unknown as { __fpTextRecords?: WeakMap<Text, TextRecord> })
      .__fpTextRecords ?? new WeakMap<Text, TextRecord>();
    (window as unknown as { __fpTextRecords?: WeakMap<Text, TextRecord> }).__fpTextRecords =
      textRecords;

    const attrRecords = (window as unknown as { __fpAttrRecords?: WeakMap<Element, AttrRecords> })
      .__fpAttrRecords ?? new WeakMap<Element, AttrRecords>();
    (window as unknown as { __fpAttrRecords?: WeakMap<Element, AttrRecords> }).__fpAttrRecords =
      attrRecords;

    let isMutating = false;
    let rafPending = false;
    const dirtyRoots = new Set<Node>();

    const processTextNode = (node: Text) => {
      if (shouldSkipElement(node.parentElement)) return;
      const current = node.nodeValue ?? '';
      if (!current.trim()) return;

      let rec = textRecords.get(node);
      if (!rec) {
        // Only track nodes that originally contain Arabic text
        if (!ARABIC_RE.test(current)) return;
        rec = { ar: current, last: current };
        textRecords.set(node, rec);
      } else if (current !== rec.last) {
        // React updated this text node to new content
        if (ARABIC_RE.test(current)) {
          rec.ar = current;
          rec.last = current;
        } else {
          // React replaced it with non-Arabic text (e.g. a number or EN code)
          textRecords.delete(node);
          return;
        }
      }

      const desired = locale === 'ar' ? rec.ar : translatePreservingWhitespace(locale, rec.ar);
      if (current !== desired) {
        rec.last = desired;
        node.nodeValue = desired;
      }
    };

    const processElementAttrs = (el: Element) => {
      if (shouldSkipElement(el)) return;
      let recs = attrRecords.get(el);

      for (const attr of TRANSLATABLE_ATTRS) {
        const current = el.getAttribute(attr);
        if (current === null) continue;

        let rec = recs?.[attr];
        if (!rec) {
          if (!ARABIC_RE.test(current)) continue;
          rec = { ar: current, last: current };
          if (!recs) {
            recs = {};
            attrRecords.set(el, recs);
          }
          recs[attr] = rec;
        } else if (current !== rec.last) {
          if (ARABIC_RE.test(current)) {
            rec.ar = current;
            rec.last = current;
          } else {
            delete recs![attr];
            continue;
          }
        }

        const desired = locale === 'ar' ? rec.ar : translatePreservingWhitespace(locale, rec.ar);
        if (current !== desired) {
          rec.last = desired;
          el.setAttribute(attr, desired);
        }
      }
    };

    const scanSubtree = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        processTextNode(node as Text);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      if (shouldSkipElement(el)) return;

      processElementAttrs(el);
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let curr: Node | null = walker.nextNode();
      while (curr) {
        if (curr.nodeType === Node.TEXT_NODE) {
          processTextNode(curr as Text);
        } else if (curr.nodeType === Node.ELEMENT_NODE) {
          processElementAttrs(curr as Element);
        }
        curr = walker.nextNode();
      }
    };

    const runWithGuard = (fn: () => void) => {
      if (isMutating) return;
      isMutating = true;
      try {
        fn();
      } finally {
        isMutating = false;
      }
    };

    // Initial full pass for the active locale
    runWithGuard(() => {
      scanSubtree(root);
    });

    const flush = () => {
      rafPending = false;
      if (dirtyRoots.size === 0) return;
      const batch = Array.from(dirtyRoots);
      dirtyRoots.clear();
      runWithGuard(() => {
        for (const n of batch) {
          if (n.isConnected) scanSubtree(n);
        }
      });
    };

    const scheduleFlush = () => {
      if (rafPending) return;
      rafPending = true;
      queueMicrotask(flush);
    };

    const observer = new MutationObserver((mutations) => {
      if (isMutating) return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          dirtyRoots.add(m.target);
        } else if (m.type === 'attributes') {
          dirtyRoots.add(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => dirtyRoots.add(n));
        }
      }
      if (dirtyRoots.size > 0) scheduleFlush();
    });

    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    return () => {
      observer.disconnect();
      dirtyRoots.clear();
    };
  }, [locale]);

  return null;
}
