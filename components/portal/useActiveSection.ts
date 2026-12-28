'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { sectionInView } from '@/lib/portal/nav';

/** Just under the 64px top bar plus the sections' scroll margin. */
const READING_LINE = 112;

/**
 * Which section of the page is being read, for the menu highlight. A section
 * the reader picked stays marked until they scroll by hand, because a short
 * one near the end of the page can never reach the top of the window.
 */
export function useActiveSection(
  ids: string[],
  first: string,
  enabled = true,
): [active: string, pick: (id: string) => void] {
  const [active, setActive] = useState(first);
  const held = useRef(false);
  const key = ids.join(' ');

  const pick = useCallback((id: string) => {
    held.current = true;
    setActive(id);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const sections = key.split(' ');
    let frame = 0;

    const read = () => {
      frame = 0;
      if (held.current) return;
      const boxes = sections.flatMap((id) => {
        const rect = document.getElementById(id)?.getBoundingClientRect();
        return rect ? [{ id, top: rect.top, bottom: rect.bottom }] : [];
      });
      const atEnd =
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 2;
      setActive(sectionInView(boxes, READING_LINE, atEnd) ?? first);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    const release = () => {
      held.current = false;
    };
    // Links inside the page, a bookmarked section, and the back button.
    const onHash = () => {
      const id = window.location.hash.slice(1);
      if (sections.includes(id)) pick(id);
    };

    onHash();
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('hashchange', onHash);
    for (const name of ['wheel', 'touchmove', 'keydown'] as const) {
      window.addEventListener(name, release, { passive: true });
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('hashchange', onHash);
      for (const name of ['wheel', 'touchmove', 'keydown'] as const) {
        window.removeEventListener(name, release);
      }
    };
  }, [enabled, first, key, pick]);

  return [active, pick];
}
