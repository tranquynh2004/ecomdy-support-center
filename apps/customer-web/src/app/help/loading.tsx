import { Skeleton } from '../../components/States';

export default function HelpLoading() {
  return (
    <section aria-label="Loading help center" aria-busy="true">
      <Skeleton lines={3} block={52} columns={2} />
    </section>
  );
}
