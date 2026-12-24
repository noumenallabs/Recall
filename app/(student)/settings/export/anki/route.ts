import {myRole, overview} from '../../../../../lib/traps';
import {buildApkgBuffer} from '../../../../../lib/anki-apkg';

export const dynamic = 'force-dynamic';

export async function GET() {
  if ((await myRole().catch(() => undefined)) !== 'student') {
    return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
  }
  const data = await overview();
  if (!data) {
    return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
  }

  const apkg = await buildApkgBuffer(data.concepts, {deckName: 'Recall Traps'});
  return new Response(new Uint8Array(apkg), {
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment; filename="recall-traps.apkg"',
      'cache-control': 'no-store',
    },
  });
}
