'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useChat } from '../chat/engine';
import { markHelpHomeReady } from '../../lib/help-home-ready';

export function HomeReady() {
  const pathname = usePathname();
  const { engine } = useChat();
  const engineRef = useRef(engine);

  useLayoutEffect(() => {
    engineRef.current = engine;
  }, [engine]);

  useEffect(() => {
    markHelpHomeReady();
  }, []);

  useEffect(() => {
    let frame = 0;
    let timer = 0;
    const goToHash = (id: string, closeActiveChat = true) => {
      if (!id) return;
      if (id === 'popular' && closeActiveChat && engineRef.current.items.length > 0) {
        engineRef.current.newChat();
        frame = requestAnimationFrame(() => goToHash(id, false));
        return;
      }
      let tries = 0;
      const go = () => {
        const target = document.getElementById(id);
        if (!target) {
          if (++tries < 120) frame = requestAnimationFrame(go);
          return;
        }
        const section = target.closest('section') ?? target;
        let top = 0;
        for (
          let element: HTMLElement | null = section as HTMLElement;
          element;
          element = element.offsetParent as HTMLElement | null
        ) {
          top += element.offsetTop;
        }
        const header = document.querySelector('header')?.offsetHeight ?? 0;
        const room = window.innerHeight - header;
        const height = (section as HTMLElement).offsetHeight;
        const y =
          id === 'popular' && height + 64 < room
            ? top - header - (room - height) / 2
            : id === 'why'
              ? top - header
              : top - header - 32;
        window.scrollTo({
          top: Math.max(0, y),
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        });
        window.history.replaceState(
          window.history.state,
          '',
          window.location.pathname + window.location.search,
        );
      };
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(go);
    };

    const readHash = () => goToHash(window.location.hash.slice(1));
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
      if (!anchor) return;
      const url = new URL(anchor.href, window.location.href);
      if (
        url.origin !== window.location.origin ||
        url.pathname !== window.location.pathname ||
        !url.hash
      )
        return;
      clearTimeout(timer);
      timer = window.setTimeout(() => goToHash(url.hash.slice(1)), 0);
    };

    readHash();
    window.addEventListener('hashchange', readHash);
    document.addEventListener('click', onClick);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('hashchange', readHash);
      document.removeEventListener('click', onClick);
    };
  }, [pathname]);

  return null;
}
