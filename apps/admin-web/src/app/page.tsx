import { redirect } from 'next/navigation';

// Authenticated data stays client-fetched; the app root opens the Ecomdy workspace.
export default function HomePage() {
  redirect('/ecomdy');
}
