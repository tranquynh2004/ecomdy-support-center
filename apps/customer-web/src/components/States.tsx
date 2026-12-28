import s from './States.module.css';

/** Grey skeleton blocks. Screen readers hear "Loading…" instead of the blocks. */
export function Skeleton({
  lines = 3,
  height = 12,
  block,
  columns = 1,
}: {
  lines?: number;
  height?: number;
  block?: number;
  columns?: number;
}) {
  return (
    <div className={s.skeleton} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {block !== undefined
        ? Array.from({ length: lines }, (_, i) => (
            <div key={i} aria-hidden="true" className={s.bar} style={{ height: block }} />
          ))
        : Array.from({ length: lines }, (_, i) => (
            <div
              key={i}
              aria-hidden="true"
              className={s.bar}
              style={{ height, width: i === lines - 1 ? '60%' : '100%' }}
            />
          ))}
      <span className="sr-only" role="status">
        Loading…
      </span>
    </div>
  );
}

/**
 * Slice U1 only: marks a block whose content comes from the Help Center API (slice U2). It is not data.
 * Delete the component and its usages when U2 lands.
 */
export function DataPending() {
  return (
    <p className={s.pending}>Articles appear here once the Help Center service is connected.</p>
  );
}
