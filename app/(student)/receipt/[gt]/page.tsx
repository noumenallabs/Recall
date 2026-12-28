import type {Metadata} from 'next';
import {notFound, redirect} from 'next/navigation';
import {ReceiptView} from '../../../../components/student/ReceiptView';
import {verifiedSession} from '../../../../lib/session';
import {errorCode, myRole, receipt, requireStudent} from '../../../../lib/traps';
import type {Receipt} from '../../../../lib/traps';

export const metadata: Metadata = {title: 'GT receipt'};

export const dynamic = 'force-dynamic';

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export default async function ReceiptPage({params}: {params: Promise<{gt: string}>}) {
  const {gt} = await params;
  if (!UUID.test(gt)) {
    await requireStudent();
    notFound();
  }
  let r: Receipt | null;
  try {
    r = await receipt(gt);
  } catch (error) {
    if (errorCode(error) === '42501') {
      if ((await myRole()) !== 'student') redirect('/');
      notFound();
    }
    throw error;
  }
  if (!r) {
    if ((await verifiedSession()) === null) redirect('/');
    throw new Error('Failed to load test receipt.');
  }
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <ReceiptView receipt={r} />
    </main>
  );
}
