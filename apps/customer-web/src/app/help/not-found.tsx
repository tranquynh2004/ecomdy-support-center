import Link from 'next/link';

export default function HelpNotFound() {
  return (
    <div className="page-message">
      <h1>We couldn’t find that page</h1>
      <Link href="/help">Back to Help</Link>
    </div>
  );
}
