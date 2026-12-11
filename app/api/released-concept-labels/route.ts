import {asVerified} from '../../../lib/session';

const headers = {'Cache-Control':'private, no-store'};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  try {
    const q = typeof body?.q === 'string' ? body.q.trim() : '';
    if (q.length < 2 || q.length > 80 || /[\p{Cc}\p{Cf}]/u.test(q)) {
      return Response.json({concepts:[]},{status:400,headers});
    }
    const concepts = await asVerified(async c =>
      (await c.query('select traps.released_concept_labels($1) as r',[q])).rows[0]?.r ?? []);
    if (concepts === null) return Response.json({concepts:[]},{status:401,headers});
    return Response.json({concepts},{headers});
  } catch (e) {
    const denied = typeof e === 'object' && e !== null && 'code' in e && e.code === '42501';
    return Response.json({concepts:[]},{status:denied ? 403 : 503,headers});
  }
}
