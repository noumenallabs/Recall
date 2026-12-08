import { NextResponse } from 'next/server';
import { buildBootstrapPayload, readState } from '../../../lib/recall/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const state = readState();
  return NextResponse.json(buildBootstrapPayload(state));
}
