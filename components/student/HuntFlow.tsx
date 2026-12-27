"use client";

import { useEffect, useRef, useState } from "react";
import { Button, LinkButton } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { EmptyState } from "../ui/EmptyState";
import { SelectField } from "../ui/Field";
import type { Confidence } from "../ui/ConfidenceStrip";
import type { Graded, HuntItem, Subject } from "../../lib/traps";
import {
  applyOptionElimination,
  applyOptionSelection,
  type TextRange,
} from "../../lib/question-tools";
import { newRequestKey } from "./actions";
import { useStudentActions } from "./actions-context";
import { FocusHeader } from "./FocusHeader";
import { ReviewProvenance } from "./ReviewProvenance";
import {
  PracticeSessionShell,
  PracticeSessionSummary,
} from "./PracticeSessionShell";
import { usePracticeSession } from "./usePracticeSession";
import { todayLocal } from "./format";
import { ExaminerScoreMark } from "../svg/Charts";
import { EmptyArtwork } from "../svg/EditorialArt";
import { HuntReticleMark, TrapTransitionGlyph } from "../svg/ExamPrimitives";

const ROUND_SIZE = 5;

type Phase = "pick" | "asking" | "summary" | "empty";
type Answer = {
  conceptId: string;
  title: string;
  correct: boolean;
  sure: boolean;
};

export function HuntFlow({
  subjects,
  defaultSubject,
  preview = false,
}: {
  subjects: readonly Subject[];
  defaultSubject: Subject;
  preview?: boolean;
}) {
  const { actions: act } = useStudentActions();
  const [subject, setSubject] = useState<Subject>(defaultSubject);
  const [phase, setPhase] = useState<Phase>("pick");
  const [items, setItems] = useState<HuntItem[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [highlights, setHighlights] = useState<TextRange[]>([]);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [reveal, setReveal] = useState<Graded | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [chosenToAdd, setChosenToAdd] = useState<string[]>([]);
  const [added, setAdded] = useState<number | null>(null);
  // Entries saved so far in this round, so a retry after a partial failure only sends the rest.
  const [savedSoFar, setSavedSoFar] = useState(0);
  const [busy, setBusy] = useState(false);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // Request keys stay the same until the write succeeds, so a retry never saves twice.
  const answerKey = useRef<string | null>(null);
  const addKeys = useRef<{
    gt: string;
    entries: Record<string, string>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skippable, setSkippable] = useState(false);
  const stem = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (phase === "asking") stem.current?.focus();
  }, [index, phase]);

  const currentItem = items[index] ?? null;

  async function start() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const r = await act.huntAction(subject);
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setAnswers([]);
    setChosenToAdd([]);
    setAdded(null);
    setSavedSoFar(0);
    addKeys.current = null;
    setIndex(0);
    resetQuestion();
    if (r.data.length === 0) {
      setItems([]);
      setPhase("empty");
      return;
    }
    setItems(r.data);
    setPhase("asking");
  }

  function resetQuestion() {
    answerKey.current = null;
    session.resetForNextQuestion();
    setSelected([]);
    setEliminated([]);
    setHighlights([]);
    setSkippable(false);
    setConfidence(null);
    setReveal(null);
  }

  async function check(overrideConfidence?: Confidence) {
    const item = items[index];
    const effectiveConfidence = overrideConfidence ?? confidence;
    if (
      !item ||
      selected.length === 0 ||
      effectiveConfidence === null ||
      skippable ||
      sending.current
    )
      return;
    sending.current = true;
    setBusy(true);
    setError(null);
    answerKey.current ??= newRequestKey();
    const payload = {
      itemId: item.itemId,
      versionId: item.versionId,
      selectedIndices: selected,
      confidence: effectiveConfidence,
      mode: "hunt" as const,
      requestKey: answerKey.current,
    };
    const r = await act.answerAction(payload);
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(session.handleAnswerFailure(payload, r));
      setSkippable("skippable" in r && Boolean(r.skippable));
      return;
    }
    session.setSyncState("saved");
    session.hydrateRevealMeta(item.itemId, {
      saved: r.data.saved,
      note: r.data.note,
      tags: r.data.tags,
    });
    setReveal(r.data);
    setAnswers((list) => [
      ...list,
      {
        conceptId: item.conceptId,
        title: item.title,
        correct: r.data.correct,
        sure: effectiveConfidence === "sure",
      },
    ]);
  }

  function advance() {
    setError(null);
    if (index + 1 < items.length) {
      setIndex(index + 1);
      resetQuestion();
    } else {
      setPhase("summary");
    }
  }

  function selectOption(i: number) {
    if (!currentItem || reveal || answerKey.current) return;
    const next = applyOptionSelection(
      selected,
      eliminated,
      i,
      currentItem.selectionKind === "multiple",
    );
    setSelected(next.selected);
    setEliminated(next.eliminated);
  }

  function toggleEliminate(i: number) {
    if (!currentItem || reveal || answerKey.current) return;
    const next = applyOptionElimination(selected, eliminated, i);
    setSelected(next.selected);
    setEliminated(next.eliminated);
  }

  const session = usePracticeSession({
    act,
    preview,
    active: phase === "asking" && Boolean(currentItem),
    itemId: currentItem?.itemId ?? null,
    optionCount: currentItem?.options.length ?? 0,
    askConfidence: true,
    selectedCount: selected.length,
    revealed: Boolean(reveal),
    locked: Boolean(answerKey.current),
    onSelectOption: selectOption,
    onEliminateOption: toggleEliminate,
    onSelectConfidence: (value) => {
      if (!answerKey.current) setConfidence(value);
    },
    onCheck: () => {
      void check();
    },
    onAdvance: advance,
  });

  async function addToTraps() {
    if (sending.current || chosenToAdd.length === 0) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    addKeys.current ??= { gt: newRequestKey(), entries: {} };
    const keys = addKeys.current;
    const gt = await act.logGtAction({
      requestKey: keys.gt,
      platform: "Recall",
      name: `Subject practice: ${subject}`,
      takenOn: todayLocal(),
      nextOn: null,
      answered: null,
      flagged: null,
    });
    if (!gt.ok) {
      sending.current = false;
      setBusy(false);
      setError(gt.message);
      return;
    }
    let count = 0;
    const failed: string[] = [];
    let failure: string | null = null;
    for (const conceptId of chosenToAdd) {
      if (failure) {
        failed.push(conceptId);
        continue;
      }
      const r = await act.addEntryAction({
        gtId: gt.data,
        conceptId,
        notListedSubject: null,
        questionNo: null,
        keyDisputed: false,
        requestKey: (keys.entries[conceptId] ??= newRequestKey()),
      });
      if (!r.ok) {
        failure = r.message;
        failed.push(conceptId);
        continue;
      }
      count += 1;
    }
    sending.current = false;
    setBusy(false);
    const total = savedSoFar + count;
    if (failure) {
      // Say exactly what was saved; keep only the unsaved ones selected for a retry.
      setSavedSoFar(total);
      setChosenToAdd(failed);
      setError(`${total} saved · ${failed.length} not saved. ${failure}`);
      return;
    }
    setAdded(total);
  }

  // One chip per concept, even when two missed questions share it.
  const sureWrong = answers.filter(
    (a, i) =>
      !a.correct &&
      a.sure &&
      answers.findIndex(
        (b) => !b.correct && b.sure && b.conceptId === a.conceptId,
      ) === i,
  );
  const rightCount = answers.filter((a) => a.correct).length;

  if (phase === "pick") {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label="Subject practice" mode="hunt" />
        <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <HuntReticleMark size={28} />
          <h1 className="student-h1" style={{ margin: 0 }}>
            Subject practice
          </h1>
        </div>
        <p className="student-muted">
          Five questions from one subject. You’ll say how sure you were on each.
        </p>
        <SelectField
          label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value as Subject)}
        >
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </SelectField>
        {error ? (
          <p className="student-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="student-cta-group">
          <Button
            size="lg"
            className="student-cta"
            loading={busy}
            onClick={() => void start()}
          >
            Start {ROUND_SIZE} questions
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "empty") {
    return (
      <div className="student-stack focus-session">
        <FocusHeader label="Subject practice" mode="hunt" />
        <h1 className="student-h1">Subject practice</h1>
        <div style={{ margin: "8px 0" }}>
          <EmptyArtwork variant="cleared" />
        </div>
        <EmptyState
          title={`No questions to show in ${subject} right now.`}
          body="Subject practice shows reviewed questions you haven’t answered in the last 14 days. Try another subject; questions you missed also come back in today’s paper."
          action={
            <Button variant="secondary" onClick={() => setPhase("pick")}>
              Pick another subject
            </Button>
          }
        />
      </div>
    );
  }

  if (phase === "summary") {
    return (
      <PracticeSessionSummary
        headerLabel="Subject practice"
        mode="hunt"
        mark={
          answers.length > 0 ? (
            <ExaminerScoreMark score={rightCount} total={answers.length} />
          ) : null
        }
        heading={
          <>
            {rightCount} of {answers.length} right.
          </>
        }
        actions={
          <>
            <LinkButton href="/" size="lg" className="student-cta">
              Back to home
            </LinkButton>
            <Button
              variant="secondary"
              size="lg"
              className="student-cta"
              onClick={() => setPhase("pick")}
            >
              Practise again
            </Button>
          </>
        }
      >
        {sureWrong.length > 0 ? (
          <p>
            {sureWrong.length === 1
              ? "1 sure-but-wrong:"
              : `${sureWrong.length} sure-but-wrong:`}{" "}
            {sureWrong.map((a) => a.title).join(", ")}.
          </p>
        ) : (
          <p className="student-muted">No sure-but-wrong answers this round.</p>
        )}

        {sureWrong.length > 0 && added === null ? (
          <section className="student-section" aria-labelledby="add-traps">
            <h2 id="add-traps" className="ui-heading">
              Add it to your traps?
            </h2>
            <div className="student-chips">
              {sureWrong.map((a) => (
                <Chip
                  key={a.conceptId}
                  selected={chosenToAdd.includes(a.conceptId)}
                  onClick={() =>
                    setChosenToAdd((list) =>
                      list.includes(a.conceptId)
                        ? list.filter((id) => id !== a.conceptId)
                        : [...list, a.conceptId],
                    )
                  }
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <TrapTransitionGlyph size={20} />
                    <span>{a.title}</span>
                  </span>
                </Chip>
              ))}
            </div>
            {error ? (
              <p className="student-error" role="alert">
                {error}
              </p>
            ) : null}
            <Button
              size="lg"
              className="student-cta"
              disabled={chosenToAdd.length === 0}
              loading={busy}
              onClick={() => void addToTraps()}
            >
              {savedSoFar > 0
                ? `Retry ${chosenToAdd.length}`
                : "Add to my traps"}
            </Button>
          </section>
        ) : null}

        {added !== null ? (
          <p role="status" className="student-muted">
            {added === 0
              ? "Nothing added."
              : `Added ${added} ${added === 1 ? "trap" : "traps"} to your list.`}
          </p>
        ) : null}
      </PracticeSessionSummary>
    );
  }

  const item = currentItem;
  if (!item) return null;

  return (
    <PracticeSessionShell
      questionRoot={session.questionRoot}
      headerLabel="Subject practice progress"
      done={reveal ? index + 1 : index}
      current={index}
      total={items.length}
      mode="hunt"
      srHeading="Subject practice"
      subject={subject}
      provenance={<ReviewProvenance basis={item.reviewBasis} />}
      itemId={item.itemId}
      versionId={item.versionId}
      conceptId={item.conceptId}
      stem={item.stem}
      options={item.options}
      selected={selected}
      eliminated={eliminated}
      highlights={highlights}
      multiple={item.selectionKind === "multiple"}
      stemRef={stem}
      stemLabel={"Question " + (index + 1) + " of " + items.length}
      reviewBasis={item.reviewBasis}
      reviewedAt={item.reviewedAt}
      askConfidence
      confidence={confidence}
      onSelect={selectOption}
      onToggleEliminate={toggleEliminate}
      onChangeHighlights={(next) => {
        if (!reveal) setHighlights(next);
      }}
      onConfidence={(value) => {
        if (answerKey.current) return;
        setConfidence(value);
      }}
      reveal={reveal}
      preview={preview}
      act={act}
      intervalPreview={session.intervalPreview}
      saved={session.savedIds.has(item.itemId)}
      onToggleSave={() => void session.toggleSave(item.itemId)}
      saveBusy={session.saveBusy}
      saveError={session.saveError}
      bookmarkTags={session.bookmarkTags}
      assignedTags={session.itemTagsByItemId[item.itemId] ?? reveal?.tags ?? []}
      tagBusyByKey={session.tagBusyByKey}
      tagError={session.tagError}
      onToggleTag={(tagKey) => session.toggleItemTag(item.itemId, tagKey)}
      onCreateTag={(label) => session.createAndAttachTag(item.itemId, label)}
      queuedCount={session.queuedCount}
      queuedVersionChanged={session.queuedVersionChanged}
      sessionExpired={session.sessionExpired}
      useGuestRenewal={session.canRenewGuest || !session.canEmailSignIn}
      renewBusy={session.renewBusy}
      renewError={session.renewError}
      onRenewGuest={() => {
        setError(null);
        void session.renewGuestAndFlush();
      }}
      syncState={session.syncState}
      flushing={session.flushing}
      onFlushQueued={() => void session.flushQueued()}
      sourcesOpen={session.sourcesOpen}
      reportOpen={session.reportOpen}
      noteOpen={session.noteOpen}
      note={session.notesByItemId[item.itemId] ?? reveal?.note ?? null}
      noteBusy={session.noteBusy}
      noteError={session.noteError}
      onToggleSources={session.toggleSources}
      onToggleReport={session.toggleReport}
      onToggleNote={session.toggleNote}
      onSaveNote={(text) => session.saveNote(item.itemId, text)}
      afterQuestion={
        reveal ? (
          <p className="ui-small student-muted">
            This question is about {item.title}.
          </p>
        ) : null
      }
      error={error}
      skippable={skippable}
      skippableActions={
        <Button variant="secondary" onClick={advance}>
          Skip this question
        </Button>
      }
      busy={busy}
      onCheck={() => void check()}
      onNext={advance}
      nextLabel={index + 1 < items.length ? "Next question" : "See result"}
      checkLabel="Check answer"
    />
  );
}
