import Link from 'next/link';

/**
 * What anyone who is not a studio admin gets here. It says nothing about the
 * page, and it carries its own way back because the site header steps aside on
 * these addresses.
 */
export default function AdminNotFound() {
  return (
    <main
      id="main-content"
      className="shell flex min-h-screen flex-col items-start justify-center py-16"
    >
      <h1 className="font-display text-3xl font-semibold text-silver">
        Page not found
      </h1>
      <p className="mt-3 max-w-md text-slate-300">
        There is nothing at this address for your account.
      </p>
      <Link
        href="/dashboard"
        className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-plasma px-4 py-2 font-display text-sm font-semibold text-void transition hover:bg-plasma/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plasma focus-visible:ring-offset-2 focus-visible:ring-offset-void"
      >
        Go to your dashboard
      </Link>
    </main>
  );
}
