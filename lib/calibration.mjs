/**
 * Calibration analysis, negative-marking simulation, and Anki TSV export utilities.
 */

const EXAM_RULES = {
  'neet-pg': {
    marksPerCorrect: 4,
    penaltyMagnitude: 1,
  },
  'ini-cet': {
    marksPerCorrect: 1,
    penaltyMagnitude: 1 / 3,
  },
};

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function toNonNegativeInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.floor(num);
}

export function analyzeCalibration({
  subjects = [],
  blindSpots = { count: 0, subjects: [] },
  totalAnswered = 0,
} = {}) {
  const safeSubjects = Array.isArray(subjects) ? subjects : [];
  const safeBlindSpotSubjects = Array.isArray(blindSpots?.subjects)
    ? blindSpots.subjects
    : [];
  const safeTotalAnswered = toNonNegativeInt(totalAnswered);

  const subjectMap = new Map();

  for (const row of safeSubjects) {
    if (!row || typeof row.subject !== 'string' || row.subject.trim() === '') {
      continue;
    }
    const name = row.subject.trim();
    const answered = toNonNegativeInt(row.answered);
    const correct = Math.min(answered, toNonNegativeInt(row.correct));
    const existing = subjectMap.get(name);
    if (existing) {
      existing.answered += answered;
      existing.correct += correct;
    } else {
      subjectMap.set(name, {
        subject: name,
        answered,
        correct,
        sureWrongCount: 0,
      });
    }
  }

  let subjectBlindSpotSum = 0;
  for (const entry of safeBlindSpotSubjects) {
    if (!entry || typeof entry.subject !== 'string' || entry.subject.trim() === '') {
      continue;
    }
    const name = entry.subject.trim();
    const count = toNonNegativeInt(entry.count);
    subjectBlindSpotSum += count;
    const existing = subjectMap.get(name);
    if (existing) {
      existing.sureWrongCount += count;
    } else {
      subjectMap.set(name, {
        subject: name,
        answered: 0,
        correct: 0,
        sureWrongCount: count,
      });
    }
  }

  const totalSureWrong =
    typeof blindSpots?.count === 'number' && Number.isFinite(blindSpots.count) && blindSpots.count >= 0
      ? Math.floor(blindSpots.count)
      : subjectBlindSpotSum;

  const bySubject = Array.from(subjectMap.values()).map((item) => {
    const accuracyPct =
      item.answered > 0 ? roundTo((item.correct / item.answered) * 100, 1) : 0;
    const estimatedOverconfidencePct =
      item.answered > 0
        ? Math.min(100, roundTo((item.sureWrongCount / item.answered) * 100, 1))
        : 0;

    return {
      subject: item.subject,
      answered: item.answered,
      correct: item.correct,
      accuracyPct,
      sureWrongCount: item.sureWrongCount,
      estimatedOverconfidencePct,
    };
  });

  bySubject.sort((a, b) => {
    if (b.sureWrongCount !== a.sureWrongCount) {
      return b.sureWrongCount - a.sureWrongCount;
    }
    if (b.estimatedOverconfidencePct !== a.estimatedOverconfidencePct) {
      return b.estimatedOverconfidencePct - a.estimatedOverconfidencePct;
    }
    if (b.answered !== a.answered) {
      return b.answered - a.answered;
    }
    return a.subject.localeCompare(b.subject);
  });

  const topOverconfidentSubjects = bySubject.filter((item) => item.sureWrongCount > 0);

  const overallOverconfidencePct =
    safeTotalAnswered > 0
      ? Math.min(100, roundTo((totalSureWrong / safeTotalAnswered) * 100, 1))
      : 0;

  const hasAlert = totalSureWrong > 0;

  let calibrationSummary;
  if (totalSureWrong > 0) {
    const noun = totalSureWrong === 1 ? 'confident error' : 'confident errors';
    const leadSubjects = topOverconfidentSubjects
      .slice(0, 2)
      .map((s) => `${s.subject} (${s.sureWrongCount})`)
      .join(' and ');

    // A count of sure-but-wrong questions still open, not a rate over every answer ever given.
    calibrationSummary = leadSubjects
      ? `${totalSureWrong} ${noun} still open, led by ${leadSubjects}.`
      : `${totalSureWrong} ${noun} still open across your practice.`;
  } else if (safeTotalAnswered === 0) {
    calibrationSummary =
      'Answer questions with confidence tags to measure your calibration.';
  } else {
    // No open confident errors is not proof of calibration: earlier ones may have been fixed.
    calibrationSummary = 'No confident errors open right now.';
  }

  return {
    totalAnswered: safeTotalAnswered,
    totalSureWrong,
    overallOverconfidencePct,
    hasAlert,
    calibrationSummary,
    topOverconfidentSubjects,
    bySubject,
  };
}

export function simulateNegativeMarking(sureWrongCount, exam = 'neet-pg') {
  const normalizedExam = typeof exam === 'string' ? exam.toLowerCase() : '';
  const rules = EXAM_RULES[normalizedExam];

  if (!rules) {
    throw new RangeError(`Unsupported exam "${String(exam)}". Expected "neet-pg" or "ini-cet".`);
  }

  const wrongCount = toNonNegativeInt(sureWrongCount);
  const penaltyPerWrong = roundTo(-rules.penaltyMagnitude, 2);
  const marksLostVsSkip = roundTo(wrongCount * rules.penaltyMagnitude, 2);
  const swingPerWrong = rules.marksPerCorrect + rules.penaltyMagnitude;
  const potentialSwingVsRight = roundTo(wrongCount * swingPerWrong, 2);

  return {
    exam: normalizedExam,
    wrongCount,
    penaltyPerWrong,
    marksLostVsSkip,
    potentialSwingVsRight,
  };
}

function sanitizeTsvField(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\t+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatAnkiTag(value) {
  return sanitizeTsvField(value)
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function truncateTsvText(value, maxLen) {
  const clean = sanitizeTsvField(value);
  if (!clean || clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function buildAnkiTsv(concepts = []) {
  const lines = ['#separator:tab', '#html:false', '#tags column:3'];
  const safeConcepts = Array.isArray(concepts) ? concepts : [];

  for (const concept of safeConcepts) {
    if (!concept || typeof concept !== 'object') {
      continue;
    }

    const isQuestion =
      concept.kind === 'question' ||
      (typeof concept.itemId === 'string' && concept.itemId.length > 0 && concept.kind !== 'concept');
    const title = sanitizeTsvField(concept.title) || (isQuestion ? 'QBank question' : 'Untitled concept');
    const subject = sanitizeTsvField(concept.subject) || 'General';
    const subjectTag = formatAnkiTag(subject);
    const rawSources = Array.isArray(concept.sources)
      ? concept.sources.filter((s) => typeof s === 'string' && s.trim())
      : [];
    const rawBookmarkTags = Array.isArray(concept.bookmarkTags)
      ? concept.bookmarkTags.filter((t) => typeof t === 'string' && t.trim())
      : [];

    let front;
    let back;
    const tagList = ['recall', subjectTag ? `subject::${subjectTag}` : ''];

    if (isQuestion) {
      const stemSummary = truncateTsvText(concept.stem, 280);
      const correctAnswer = truncateTsvText(concept.correctAnswer, 220);
      const explanation = truncateTsvText(concept.explanation || concept.rationale, 400);
      const personalNote = truncateTsvText(concept.personalNote, 320);

      front = stemSummary ? sanitizeTsvField(`${title}: ${stemSummary}`) : title;
      const backParts = [
        correctAnswer ? `Answer: ${correctAnswer}` : '',
        explanation ? `Takeaway: ${explanation}` : '',
        personalNote ? `Note: ${personalNote}` : '',
        `Subject: ${subject}`,
      ].filter(Boolean);
      back = sanitizeTsvField(backParts.join(' | '));
    } else {
      const timesLogged = toNonNegativeInt(concept.timesLogged);
      const sureCorrect = toNonNegativeInt(concept.sureCorrect);
      const statusLabel = concept.clearedAt ? 'Cleared' : 'Open trap';
      const rationale = truncateTsvText(concept.rationale, 320);
      const personalNote = truncateTsvText(concept.personalNote, 320);

      front = title;
      const backParts = [
        `Subject: ${subject}`,
        `Logged: ${timesLogged}x`,
        `Sure-correct: ${sureCorrect}`,
        `Status: ${statusLabel}`,
        rationale ? `Takeaway: ${rationale}` : '',
        personalNote ? `Note: ${personalNote}` : '',
      ].filter(Boolean);
      back = sanitizeTsvField(backParts.join(' | '));

      const statusTag = concept.clearedAt ? 'status::cleared' : 'status::open_trap';
      tagList.push(statusTag);
    }

    const seenTags = new Set(tagList.filter(Boolean));
    for (const src of rawSources) {
      const slug = formatAnkiTag(src);
      const tag = slug ? `source::${slug}` : '';
      if (tag && !seenTags.has(tag)) {
        seenTags.add(tag);
        tagList.push(tag);
      }
    }
    for (const btag of rawBookmarkTags) {
      const slug = formatAnkiTag(btag);
      const tag = slug ? `bookmark::${slug}` : '';
      if (tag && !seenTags.has(tag)) {
        seenTags.add(tag);
        tagList.push(tag);
      }
    }

    const tags = tagList.filter(Boolean).join(' ');
    lines.push(`${front}\t${back}\t${tags}`);
  }

  return lines.join('\n');
}
