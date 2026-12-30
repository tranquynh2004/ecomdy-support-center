'use client';

import NextLink, { type LinkProps as NextLinkProps } from 'next/link';
import {
  useParams as useNextParams,
  usePathname,
  useRouter as useNextRouter,
  useSearchParams as useNextSearchParams,
} from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  type AnchorHTMLAttributes,
  type ReactNode,
} from 'react';

type LinkTo = NextLinkProps['href'];
type RouterLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  to: LinkTo;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: NextLinkProps['prefetch'];
  state?: unknown;
};

export function Link({ to, state: _state, ...props }: RouterLinkProps) {
  return <NextLink href={to} {...props} />;
}

type NavLinkProps = Omit<RouterLinkProps, 'className'> & {
  end?: boolean;
  className?: string | ((state: { isActive: boolean }) => string | undefined);
};

export function NavLink({ to, end = false, className, state: _state, ...props }: NavLinkProps) {
  const pathname = usePathname();
  const target =
    typeof to === 'string'
      ? (to.split(/[?#]/, 1)[0] ?? '')
      : typeof to === 'object' && to !== null && 'pathname' in to
        ? (to.pathname ?? '')
        : '';
  const isActive = end
    ? pathname === target
    : pathname === target || pathname.startsWith(`${target}/`);
  const resolvedClassName = typeof className === 'function' ? className({ isActive }) : className;

  return (
    <NextLink
      href={to}
      className={resolvedClassName}
      aria-current={isActive ? 'page' : undefined}
      {...props}
    />
  );
}

export function Navigate({
  to,
  replace = false,
}: {
  to: string;
  replace?: boolean;
  state?: unknown;
}) {
  const router = useNextRouter();
  useEffect(() => {
    if (replace) router.replace(to);
    else router.push(to);
  }, [replace, router, to]);
  return null;
}

export function useNavigate() {
  const router = useNextRouter();
  return useCallback(
    (to: string, options?: { replace?: boolean; state?: unknown }) => {
      if (options?.replace) router.replace(to);
      else router.push(to);
    },
    [router],
  );
}

export function useParams<T extends Record<string, string | string[]>>() {
  const params = useNextParams<Record<string, string | string[]>>();
  const slug = params.slug;
  const id = Array.isArray(slug) ? slug.at(-1) : slug;
  return { ...params, ...(id ? { id } : {}) } as T;
}

export function useLocation() {
  const pathname = usePathname();
  const searchParams = useNextSearchParams();
  const query = searchParams.toString();
  return {
    pathname,
    search: query ? `?${query}` : '',
    hash: '',
    state: null as unknown,
    key: '',
  };
}

type SearchParamsValue =
  string | URLSearchParams | Record<string, string | string[]> | Array<[string, string]>;

type SearchParamsInit = SearchParamsValue | ((current: URLSearchParams) => SearchParamsValue);

export function useSearchParams() {
  const router = useNextRouter();
  const pathname = usePathname();
  const current = useNextSearchParams();

  const setSearchParams = useCallback(
    (next: SearchParamsInit, options?: { replace?: boolean }) => {
      const currentParams = new URLSearchParams(current.toString());
      const resolved = typeof next === 'function' ? next(currentParams) : next;
      const nextParams =
        resolved instanceof URLSearchParams
          ? resolved
          : typeof resolved === 'string'
            ? new URLSearchParams(resolved)
            : new URLSearchParams(
                Array.isArray(resolved)
                  ? resolved
                  : Object.entries(resolved).flatMap(([key, value]) =>
                      Array.isArray(value) ? value.map((item) => [key, item]) : [[key, value]],
                    ),
              );
      const query = nextParams.toString();
      const href = query ? `${pathname}?${query}` : pathname;
      if (options?.replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [current, pathname, router],
  );

  return [new URLSearchParams(current.toString()), setSearchParams] as const;
}

const outletContext = createContext<ReactNode>(null);

export function OutletProvider({ children, element }: { children: ReactNode; element: ReactNode }) {
  return <outletContext.Provider value={element}>{children}</outletContext.Provider>;
}

export function Outlet() {
  return useContext(outletContext);
}
