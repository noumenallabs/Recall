import 'server-only';
import {asVerified} from './session';

export const sourceUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sourceRevision = /^[0-9a-f]{64}$/;

type SourceRow = {id: string; ordinal: number; subject: string; topic: string | null; stem: string; keyed: boolean; alias: boolean};
type SourceListing = {
  revision: string;
  total: number;
  subjects: {name: string; count: number}[];
  rows: SourceRow[];
};
export type SourceQuestion = {
  id: string;
  revision: string;
  subject: string;
  topic: string | null;
  conceptId: string | null;
  split: string;
  sourceLine: number;
  sourceHash: string;
  sourceRevision: string;
  sourceChoiceType: string | null;
  stem: string | null;
  options: (string | null)[];
  keyed: boolean;
  canonical: string;
  recallId: string | null;
  aliases: string[];
  next: string | null;
};
export type SourceResult = {correct: boolean | null; answerIndex: number | null; explanation: string | null};

async function sourceRpc<T>(sql: string, args: unknown[]): Promise<T | null> {
  return asVerified(async (client) => (await client.query<{r: T | null}>(sql, args)).rows[0]?.r ?? null);
}

export const browseSourceBank = (subject: string | null, query: string | null, after: number) =>
  sourceRpc<SourceListing>('select source_bank.browse($1,$2,$3) as r', [subject, query, after]);
export const getSourceQuestion = (revision: string | null, id: string) =>
  sourceRpc<SourceQuestion>('select source_bank.question($1,$2) as r', [revision, id]);
export const checkSourceQuestion = (revision: string, id: string, selected: number) =>
  sourceRpc<SourceResult>('select source_bank.check_answer($1,$2,$3) as r', [revision, id, selected]);
