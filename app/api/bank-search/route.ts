import {asVerified} from '../../../lib/session';

const headers = {'Cache-Control': 'private, no-store'};
const EMPTY = {subjects: [], concepts: [], questions: []};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  try {
    const q = typeof body?.q === 'string' ? body.q.trim() : '';
    if (q.length < 2 || q.length > 80 || /[\p{Cc}\p{Cf}]/u.test(q)) {
      return Response.json(EMPTY, {status: 400, headers});
    }
    const rawLimit = body?.limit;
    const limit =
      typeof rawLimit === 'number' && Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 20
        ? rawLimit
        : 8;
    const result = await asVerified(async (c) =>
      (await c.query('select traps.search_bank($1, $2) as r', [q, limit])).rows[0]?.r ?? EMPTY,
    );
    if (result === null) return Response.json(EMPTY, {status: 401, headers});
    return Response.json(result, {headers});
  } catch (e) {
    const denied = typeof e === 'object' && e !== null && 'code' in e && e.code === '42501';
    return Response.json(EMPTY, {status: denied ? 403 : 503, headers});
  }
}
