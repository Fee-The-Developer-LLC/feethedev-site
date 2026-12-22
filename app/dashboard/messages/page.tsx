import { redirect } from 'next/navigation';

/** Lets a client open or bookmark Messages directly. */
export default function DashboardMessagesPage() {
  redirect('/dashboard?view=messages');
}
