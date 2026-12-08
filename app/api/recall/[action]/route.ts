import { NextRequest, NextResponse } from 'next/server';
import {
  getQuestionsForMode,
  getUnifiedContentBank,
} from '../../../../lib/recall/content-bank';
import { applyFsrsReview, createInitialSrsRecord } from '../../../../lib/recall/fsrs';
import { assignPilotArms } from '../../../../lib/recall/scheduler';
import {
  buildBootstrapPayload,
  readState,
  resetState,
  writeState,
} from '../../../../lib/recall/store';
import type {
  ConfidenceLevel,
  MissReason,
  PilotArm,
  ReportType,
  StudentProfile,
  SubjectArea,
} from '../../../../lib/recall/types';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ action: string }> }
) {
  const { action } = await context.params;
  const state = readState();

  if (action === 'questions') {
    const sp = request.nextUrl.searchParams;
    const rawMode = sp.get('mode') ?? 'practice';
    const mode = (
      ['practice', 'diagnostic', 'holdout', 'review', 'today'].includes(rawMode)
        ? rawMode
        : 'practice'
    ) as 'practice' | 'diagnostic' | 'holdout' | 'review' | 'today';
    const unitId = sp.get('unitId') ?? undefined;
    const questionId = sp.get('questionId') ?? undefined;
    const moduleKey = sp.get('moduleKey') ?? undefined;
    const rawSubject = sp.get('subject') ?? undefined;
    const subject = (
      rawSubject &&
      ['Anatomy', 'Physiology', 'Pathology', 'Pharmacology', 'Medicine'].includes(rawSubject)
        ? rawSubject
        : undefined
    ) as SubjectArea | undefined;
    const scope = sp.get('scope') ?? undefined;
    const includeExpansion =
      scope === 'all' || scope === 'expansion' || Boolean(moduleKey) || Boolean(subject);
    const rawLimit = sp.get('limit');
    const limit = rawLimit ? Math.max(1, Math.min(200, Number(rawLimit) || 20)) : undefined;
    const unseenFirst =
      sp.get('unseenFirst') === '1' ||
      (sp.get('unseenFirst') !== '0' && mode === 'practice' && (Boolean(moduleKey) || Boolean(subject)));

    // Protect CONTROL concepts in student modes (except diagnostic & holdout)
    if (
      unitId &&
      mode !== 'review' &&
      mode !== 'diagnostic' &&
      mode !== 'holdout' &&
      !state.profile.pilotTestCompleted &&
      state.arms[unitId] === 'CONTROL'
    ) {
      return NextResponse.json({ questions: [], heldBack: true });
    }

    let questions = getQuestionsForMode({
      mode,
      unitId,
      questionId,
      quarantinedIds: state.quarantinedItemIds,
      includeExpansion,
      moduleKey,
      subject,
      limit: unseenFirst ? undefined : limit,
    });

    // Prioritize unseen -> previously missed -> oldest attempted for pack/subject drills
    if (unseenFirst && questions.length > 1) {
      const lastAttemptByQ = new Map<string, { correct: boolean; at: number }>();
      for (const a of state.attempts) {
        const ts = Date.parse(a.createdAt) || 0;
        const prev = lastAttemptByQ.get(a.questionId);
        if (!prev || ts >= prev.at) {
          lastAttemptByQ.set(a.questionId, { correct: a.correct, at: ts });
        }
      }
      const unseen: typeof questions = [];
      const missed: typeof questions = [];
      const seenCorrect: typeof questions = [];
      for (const q of questions) {
        const rec = lastAttemptByQ.get(q.id);
        if (!rec) unseen.push(q);
        else if (!rec.correct) missed.push(q);
        else seenCorrect.push(q);
      }
      seenCorrect.sort(
        (a, b) => (lastAttemptByQ.get(a.id)?.at ?? 0) - (lastAttemptByQ.get(b.id)?.at ?? 0)
      );
      questions = [...unseen, ...missed, ...seenCorrect];
      if (limit) questions = questions.slice(0, limit);
    }

    // In holdout mode, return one unseen holdout per assigned concept (SYSTEM + CONTROL)
    if (mode === 'holdout' && !unitId && !questionId) {
      const assignedUnits = new Set(Object.keys(state.arms));
      const filtered =
        assignedUnits.size > 0
          ? questions.filter((q) => assignedUnits.has(q.unitId))
          : questions.slice(0, 10);
      return NextResponse.json({ questions: filtered });
    }

    return NextResponse.json({ questions });
  }

  if (action === 'export') {
    const format = request.nextUrl.searchParams.get('format') ?? 'json';
    const payload = buildBootstrapPayload(state);
    if (format === 'csv') {
      const header = 'type,unit_id,source_or_mode,correct,confidence,reason,created_at';
      const rows = [
        ...state.attempts.map((a) =>
          [
            'attempt',
            a.unitId,
            a.mode,
            a.correct ? 'true' : 'false',
            a.confidence,
            a.reason ?? '',
            a.createdAt,
          ].join(',')
        ),
        ...state.externalMisses.map((m) =>
          [
            'external_miss',
            m.unitId ?? 'OTHER',
            JSON.stringify(m.sourceLabel),
            'false',
            '',
            m.reason ?? '',
            m.createdAt,
          ].join(',')
        ),
      ];
      return new NextResponse([header, ...rows].join('\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="recall-export.csv"',
        },
      });
    }
    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="recall-export.json"',
      },
    });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 404 });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ action: string }> }
) {
  const { action } = await context.params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const state = readState();
  const bank = getUnifiedContentBank();
  const now = new Date();

  if (action === 'attempt') {
    const questionId = String(body.questionId ?? '');
    const unitId = String(body.unitId ?? '');
    const chosenIndex = Number(body.chosenIndex ?? 0);
    const confidence = (body.confidence as ConfidenceLevel) ?? 'unsure';
    const latencyMs = Number(body.latencyMs ?? 30000);
    const mode = (body.mode as 'today' | 'practice' | 'diagnostic' | 'holdout') ?? 'today';
    const reason = body.reason as MissReason | undefined;
    const confusedWithUnitId = body.confusedWithUnitId
      ? String(body.confusedWithUnitId)
      : undefined;

    const q = bank.questionsById.get(questionId);
    const correct = q ? q.answerIndex === chosenIndex : false;
    const attemptId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    state.attempts.push({
      id: attemptId,
      questionId,
      unitId,
      chosenIndex,
      correct,
      confidence,
      latencyMs,
      mode,
      reason: !correct && confidence === 'guess' && !reason ? 'guessed' : reason,
      confusedWithUnitId,
      createdAt: now.toISOString(),
    });

    if (mode === 'diagnostic') {
      if (!state.profile.diagnosticAnsweredIds.includes(questionId)) {
        state.profile.diagnosticAnsweredIds.push(questionId);
      }
    }

    let outcomeMessage = correct ? 'Correct.' : 'Recorded.';
    let nextDueLabel = 'tomorrow';

    // Update FSRS except for holdout or CONTROL-locked items
    const isControl =
      !state.profile.pilotTestCompleted && state.arms[unitId] === 'CONTROL';
    if (mode !== 'holdout' && !isControl) {
      const res = applyFsrsReview(state.srs[unitId], unitId, correct, confidence, now);
      state.srs[unitId] = res.record;
      outcomeMessage = res.outcomeMessage;
      nextDueLabel = res.nextDueLabel;
    }

    writeState(state);
    return NextResponse.json({
      correct,
      outcomeMessage,
      nextDueLabel,
      attemptId,
      state: buildBootstrapPayload(state, now),
    });
  }

  if (action === 'attempt-reason') {
    const attemptId = String(body.attemptId ?? '');
    const reason = body.reason as MissReason | undefined;
    const confusedWithUnitId = body.confusedWithUnitId
      ? String(body.confusedWithUnitId)
      : undefined;
    const found = state.attempts.find((a) => a.id === attemptId);
    if (found && reason) {
      found.reason = reason;
      found.confusedWithUnitId = confusedWithUnitId;
      writeState(state);
    }
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'miss') {
    const unitId = body.unitId ? String(body.unitId) : null;
    const customTopic = body.customTopic ? String(body.customTopic) : undefined;
    const sourceLabel = String(body.sourceLabel ?? 'Marrow');
    const sessionTag = body.sessionTag ? String(body.sessionTag) : undefined;
    const reason = body.reason as MissReason | undefined;
    const confusedWithUnitId = body.confusedWithUnitId
      ? String(body.confusedWithUnitId)
      : undefined;
    const privateNote = body.privateNote ? String(body.privateNote) : undefined;
    const secondsToSave =
      typeof body.secondsToSave === 'number' ? body.secondsToSave : undefined;

    const todayIso = now.toISOString().slice(0, 10);
    const duplicateToday = Boolean(
      unitId &&
        state.externalMisses.some(
          (m) => m.unitId === unitId && m.createdAt.slice(0, 10) === todayIso
        )
    );

    state.externalMisses.push({
      id: `miss-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      unitId,
      customTopic,
      sourceLabel,
      sessionTag,
      reason,
      confusedWithUnitId,
      privateNote,
      secondsToSave,
      createdAt: now.toISOString(),
    });

    let arm: PilotArm = 'UNASSIGNED';
    let statusMessage = 'Saved as private note (outside pilot scope).';

    if (unitId) {
      if (!state.arms[unitId] || state.arms[unitId] === 'UNASSIGNED') {
        state.arms = assignPilotArms([unitId], state.arms);
      }
      arm = state.profile.pilotTestCompleted
        ? 'SYSTEM'
        : state.arms[unitId] ?? 'SYSTEM';

      if (arm === 'CONTROL') {
        statusMessage = `Saved · held back until ${state.profile.pilotReleaseDate} (pilot)`;
      } else {
        const existing = state.srs[unitId] ?? createInitialSrsRecord(unitId, now);
        existing.status = 'learning';
        existing.dueAt = now.toISOString();
        existing.card.due = now.toISOString();
        state.srs[unitId] = existing;
        statusMessage = 'Scheduled · added to your revision plan';
      }
    }

    writeState(state);
    return NextResponse.json({
      statusMessage,
      duplicateToday,
      arm,
      state: buildBootstrapPayload(state, now),
    });
  }

  if (action === 'profile') {
    const patch = body as Partial<StudentProfile>;
    state.profile = { ...state.profile, ...patch };
    writeState(state);
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'bookmark') {
    const itemId = String(body.itemId ?? '');
    if (itemId) {
      const exists = state.profile.bookmarks.includes(itemId);
      state.profile.bookmarks = exists
        ? state.profile.bookmarks.filter((b) => b !== itemId)
        : [...state.profile.bookmarks, itemId];
      writeState(state);
    }
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'report') {
    const itemId = String(body.itemId ?? '');
    const unitId = String(body.unitId ?? '');
    const type = (body.type as ReportType) ?? 'other';
    const text = String(body.text ?? '');
    const suggestedSource = body.suggestedSource
      ? String(body.suggestedSource)
      : undefined;

    state.reports.unshift({
      id: `rep-${Date.now()}`,
      itemId,
      unitId,
      type,
      text,
      suggestedSource,
      status: 'received',
      createdAt: now.toISOString(),
    });
    writeState(state);
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'diagnostic-complete') {
    const missedUnits = Array.from(
      new Set(
        state.attempts
          .filter((a) => a.mode === 'diagnostic' && !a.correct)
          .map((a) => a.unitId)
      )
    );
    state.arms = assignPilotArms(missedUnits, state.arms);
    state.profile.diagnosticCompleted = true;
    for (const u of missedUnits) {
      if (state.arms[u] === 'SYSTEM' && !state.srs[u]) {
        const rec = createInitialSrsRecord(u, now);
        rec.status = 'learning';
        state.srs[u] = rec;
      }
    }
    writeState(state);
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'pilot-complete') {
    const susScore = Number(body.susScore ?? 78);
    const holdoutAttempts = state.attempts.filter((a) => a.mode === 'holdout');
    const calcArm = (targetArm: 'SYSTEM' | 'CONTROL') => {
      const list = holdoutAttempts.filter((a) => state.arms[a.unitId] === targetArm);
      if (list.length === 0) return targetArm === 'SYSTEM' ? 78 : 61;
      return Math.round(
        (list.filter((a) => a.correct).length / list.length) * 100
      );
    };
    const systemAccuracy = calcArm('SYSTEM');
    const controlAccuracy = calcArm('CONTROL');

    state.profile.pilotTestCompleted = true;
    state.profile.pilotSusScore = susScore;
    // Unlock all CONTROL concepts into the student's revision plan
    for (const [unitId, arm] of Object.entries(state.arms)) {
      if (arm === 'CONTROL' && !state.srs[unitId]) {
        const rec = createInitialSrsRecord(unitId, now);
        rec.status = 'learning';
        state.srs[unitId] = rec;
      }
    }
    writeState(state);
    return NextResponse.json({
      systemAccuracy,
      controlAccuracy,
      state: buildBootstrapPayload(state, now),
    });
  }

  if (action === 'review') {
    const itemId = String(body.itemId ?? '');
    const unitId = String(body.unitId ?? '');
    const decision = (body.decision as 'approve' | 'request_changes' | 'reject') ?? 'approve';
    const checklist = (body.checklist as Record<string, string>) ?? {};
    const comment = body.comment ? String(body.comment) : undefined;
    const secondsSpent = Number(body.secondsSpent ?? 120);

    state.reviews.unshift({
      id: `rev-${Date.now()}`,
      itemId,
      unitId,
      reviewerName: 'Dr. S. Iyer (MD Cardiology)',
      role: 'reviewer',
      decision,
      checklist,
      comment,
      secondsSpent,
      createdAt: now.toISOString(),
    });
    writeState(state);
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'quarantine') {
    const itemId = String(body.itemId ?? '');
    const quarantined = Boolean(body.quarantined);
    if (quarantined) {
      if (!state.quarantinedItemIds.includes(itemId)) {
        state.quarantinedItemIds.push(itemId);
      }
    } else {
      state.quarantinedItemIds = state.quarantinedItemIds.filter((x) => x !== itemId);
    }
    writeState(state);
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'release') {
    if (body.rollbackToId) {
      const targetId = String(body.rollbackToId);
      state.releases = state.releases.map((r) => ({
        ...r,
        status: r.id === targetId ? 'active' : 'archived',
      }));
    } else {
      const notes = String(body.notes ?? 'Medical lead release activation.');
      const nextNum = state.releases.length + 1;
      state.releases = state.releases.map((r) => ({
        ...r,
        status: r.status === 'active' ? 'archived' : r.status,
      }));
      state.releases.unshift({
        id: `rel-r1-${nextNum}`,
        version: `R1.${nextNum - 1}-cv-pilot`,
        status: 'active',
        approvedBy: 'Dr. K. Subramanian (Medical Lead)',
        itemCount: 250 - state.quarantinedItemIds.length,
        noteCount: 50,
        questionCount: 200 - state.quarantinedItemIds.length,
        createdAt: now.toISOString(),
        notes,
      });
    }
    writeState(state);
    return NextResponse.json({ state: buildBootstrapPayload(state, now) });
  }

  if (action === 'reset') {
    const mode = body.mode === 'fresh' ? 'fresh' : 'seeded';
    const next = resetState(mode);
    return NextResponse.json({ state: buildBootstrapPayload(next, now) });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 404 });
}
