import { ref, requireFit as check } from '../fit/charts.mjs';

export function compareGap({ gapId, wears, costs }) {
  check(Number.isSafeInteger(wears) && wears > 0);
  const paths = ['buy', 'borrow', 'rent', 'alter'].map((path) => {
    const totalMinor = costs[path] ?? null;
    check(
      totalMinor === null ||
        (Number.isSafeInteger(totalMinor) && totalMinor >= 0),
    );
    return {
      path,
      totalMinor,
      perWearMinor: totalMinor == null ? null : Math.round(totalMinor / wears),
    };
  });
  return {
    type: 'ComparisonCard',
    gapId: ref(gapId),
    currency: 'CNY',
    wears,
    paths,
  };
}

export function createCirculation({ now = Date.now } = {}) {
  const garments = new Map(),
    loans = new Map();
  const key = (owner, id) => JSON.stringify([ref(owner), ref(id)]);
  function get(owner, id) {
    const g = garments.get(key(owner, id));
    check(g, 'NOT_FOUND', 404);
    return g;
  }
  function register({ owner, id, availability, kind }) {
    check(
      availability === 'available' &&
        kind !== 'candidate' &&
        !garments.has(key(owner, id)),
    );
    garments.set(key(owner, id), { owner, id, availability, revision: 0 });
  }
  function transition(
    owner,
    id,
    { availability, revision, loanId, dueAt, reminderConsent = false },
  ) {
    const g = get(owner, id);
    check(g.revision === revision, 'REVISION_CONFLICT', 409);
    const valid =
      g.availability === 'available'
        ? ['in_laundry', 'lent', 'altering', 'resold']
        : ['in_laundry', 'altering'].includes(g.availability)
          ? ['available']
          : [];
    check(valid.includes(availability), 'INVALID_TRANSITION', 409);
    if (availability === 'lent') {
      check(Number.isSafeInteger(dueAt) && !loans.has(key(owner, loanId)));
      loans.set(key(owner, loanId), {
        owner,
        id,
        loanId,
        dueAt,
        authorized: reminderConsent === true,
      });
      g.loanId = loanId;
    }
    g.availability = availability;
    g.revision++;
    return { ...g };
  }
  function find(owner, loanId) {
    const loan = loans.get(key(owner, loanId));
    check(loan, 'NOT_FOUND', 404);
    return loan;
  }
  function confirmReturn(owner, loanId) {
    const loan = find(owner, loanId);
    const g = get(owner, loan.id);
    if (!loan.closed) {
      check(
        g.availability === 'lent' && g.loanId === loanId,
        'LOAN_CHANGED',
        409,
      );
      loan.closed = true;
      delete g.loanId;
      g.availability = 'available';
      g.revision++;
    }
    return { ...g };
  }
  function isDue(owner, loanId) {
    const loan = find(owner, loanId);
    return loan.authorized && !loan.closed && loan.dueAt <= now();
  }
  // Atomic in-process claim. R must recheck isDue and delivery authorization just before send.
  function reminders(owner) {
    ref(owner);
    const events = [];
    for (const l of loans.values())
      if (l.owner === owner && !l.claimed && isDue(owner, l.loanId)) {
        l.claimed = true;
        events.push({
          loanId: l.loanId,
          garmentId: l.id,
          dueAt: l.dueAt,
          dedupeKey: key(owner, l.loanId),
        });
      }
    return events;
  }
  return {
    register,
    transition,
    confirmReturn,
    reminders,
    isDue,
    revoke(owner, loanId) {
      find(owner, loanId).authorized = false;
    },
    today(owner) {
      return [...garments.values()]
        .filter((g) => g.owner === ref(owner) && g.availability === 'available')
        .map((g) => g.id);
    },
    state(owner, id) {
      return { ...get(owner, id) };
    },
  };
}
