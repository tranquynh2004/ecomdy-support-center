import { redirect } from 'next/navigation';

// Until the session gate exists, every visit goes to the login page. Authenticated data is client-fetched only.
export default function HomePage() {
  redirect('/login');
}
