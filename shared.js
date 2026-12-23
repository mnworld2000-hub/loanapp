// GENERATED from backend/Code.gs by tools/sync_shared.py. Do not edit here.
function sum_(arr, f) { return arr.reduce(function (t, x) { return t + f(x); }, 0); }
function round2_(x) { return Math.round(x * 100) / 100; }
function addDays_(s, n) { const t = new Date(Date.parse(s) + n * 864e5); return t.toISOString().slice(0, 10); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)); }
function weeksElapsed_(week, start) {
  if (!start) return null;
  return Math.floor((Date.parse(week) - Date.parse(start)) / 604800000);
}

/** Routes in visiting order for a week: the latest saved order that starts on or before that week. */
function routesFor_(db, week) {
  const rows = (db.routeorder || []).filter(function (o) { return o.week_date <= week; })
    .sort(function (a, b) { return a.week_date < b.week_date ? -1 : 1; });
  if (!rows.length) return db.routes;
  const ids = String(rows[rows.length - 1].route_ids).split(',').map(function (s) { return s.trim(); });
  const byId = {};
  db.routes.forEach(function (r) { byId[r.route_id] = r; });
  const out = [];
  ids.forEach(function (id) { if (byId[id]) { out.push(byId[id]); delete byId[id]; } });
  db.routes.forEach(function (r) { if (byId[r.route_id]) out.push(r); });
  return out;
}

/** Phone numbers: keep digits, spaces, + and dashes; one primary plus optional others (comma separated in 'phone2'). */
function cleanPhone_(v) { return String(v == null ? '' : v).replace(/[^0-9+]/g, '').slice(0, 15); }
function phonesOf_(l) {
  const out = [];
  const p = cleanPhone_(l.phone);
  if (p) out.push(p);
  String(l.phone2 || '').split(',').forEach(function (x) { x = cleanPhone_(x); if (x && out.indexOf(x) < 0) out.push(x); });
  return out;
}
function chargeOf_(d, pct) { return (d.charge === null || d.charge === undefined) ? d.adapu * pct : d.charge; }

function cashBook_(db, week, memo) {
  memo = memo || {};
  if (memo[week]) return memo[week];
  const wk = db.weeks.filter(function (w) { return w.week_date === week; })[0];
  if (!wk) return null;
  const pct = db.settings.charge_pct;
  const loanRoute = {};
  db.loans.forEach(function (l) { loanRoute[l.loan_id] = l.route_id; });

  const isU = function (m) { return m === 'upi'; };
  let open = wk.first_route_opening;   // total chain (cash + UPI)
  let openC = wk.first_route_opening;  // cash chain
  const lines = routesFor_(db, week).map(function (r) {
    const pay = db.payments.filter(function (p) { return p.week_date === week && loanRoute[p.loan_id] === r.route_id; });
    const collU = sum_(pay.filter(function (p) { return p.mode === 'upi'; }), function (p) { return p.amount; });
    const coll = sum_(pay, function (p) { return p.amount; });
    const dis = db.dis.filter(function (x) { return x.week_date === week && loanRoute[x.loan_id] === r.route_id; });
    const adapu = sum_(dis, function (x) { return x.adapu; });
    const adapuU = sum_(dis.filter(function (x) { return isU(x.adapu_mode); }), function (x) { return x.adapu; });
    const waived = sum_(dis, function (x) { return x.waived; });
    const waivedU = sum_(dis.filter(function (x) { return isU(x.charge_mode); }), function (x) { return x.waived; });
    const charge = round2_(sum_(dis, function (x) { return chargeOf_(x, pct); }));
    const chargeU = round2_(sum_(dis.filter(function (x) { return isU(x.charge_mode); }), function (x) { return chargeOf_(x, pct); }));
    const ex = db.exp.filter(function (x) { return x.week_date === week && x.route_id === r.route_id; });
    const exp = sum_(ex, function (x) { return x.amount; });
    const expU = sum_(ex.filter(function (x) { return isU(x.mode); }), function (x) { return x.amount; });
    const rc = (db.routecash || []).filter(function (x) { return x.week_date === week && x.route_id === r.route_id; })[0];
    const closing = round2_(open + coll + charge - adapu - waived - exp);
    const view = function (o, unused, c_, ch, a_, w_, e_) {
      return { opening: o, collection: c_, charge: ch, adapu: a_, waived: w_, expense: e_, closing: round2_(o + c_ + ch - a_ - w_ - e_) };
    };
    const cash = view(openC, 0, coll - collU, round2_(charge - chargeU), adapu - adapuU, waived - waivedU, exp - expU);
    const upiV = view(0, 0, collU, chargeU, adapuU, waivedU, expU);
    const line = { route_id: r.route_id, name: r.name, opening: open, collection: coll, upi: collU, charge: charge, adapu: adapu, waived: waived, expense: exp, closing: closing,
                   cash: cash, upi_view: upiV, cash_in_hand: rc ? rc.cash_in_hand : null };
    open = closing;
    openC = cash.closing;
    return line;
  });
  const tot = {
    collection: sum_(lines, function (x) { return x.collection; }), upi: sum_(lines, function (x) { return x.upi; }), charge: sum_(lines, function (x) { return x.charge; }),
    adapu: sum_(lines, function (x) { return x.adapu; }), waived: sum_(lines, function (x) { return x.waived; }),
    expense: sum_(lines, function (x) { return x.expense; })
  };
  const sumView = function (key, k) { return round2_(sum_(lines, function (x) { return x[key][k]; })); };
  const allView = function (key, opening, closing) {
    return { opening: opening, collection: sumView(key, 'collection'), charge: sumView(key, 'charge'), adapu: sumView(key, 'adapu'), waived: sumView(key, 'waived'), expense: sumView(key, 'expense'), closing: closing };
  };
  const first = wk.first_route_opening;
  const lastOf = function (key) { return lines.length ? lines[lines.length - 1][key].closing : first; };
  const totalClosing = lines.length ? lines[lines.length - 1].closing : first;
  const cashClosing = lastOf('cash');
  const counted = wk.counted_cash === null ? null : wk.counted_cash;
  const cb = {
    week_date: week, status: wk.status, total_opening: first, first_route_opening: first,
    lines: lines, totals: tot,
    all: { cash: allView('cash', first, cashClosing), upi_view: allView('upi_view', 0, sumView('upi_view', 'closing')) },
    total_closing: totalClosing, upi_total: tot.upi, cash_closing: cashClosing, counted_cash: wk.counted_cash,
    expected_cash: counted === null ? null : counted,
    diff: counted === null ? null : round2_(counted - cashClosing),
    note: wk.note, closed_by: wk.closed_by, closed_at: wk.closed_at
  };
  memo[week] = cb;
  return cb;
}

/* Possible double entry: same amount, entered on the same day (cash or UPI), still not undone.
   Only a hint. Nothing is changed or removed automatically. Excel-imported entries are skipped. */
function dupGroups_(entries) {
  const g = {};
  (entries || []).forEach(function (e) {
    const day = String(e.at || '').slice(0, 10);
    if (!day || e.imported || String(e.id).indexOf('IMP-') === 0) return;
    const k = round2_(e.amount) + '|' + day;
    (g[k] = g[k] || []).push(e);
  });
  return Object.keys(g).map(function (k) { return g[k]; }).filter(function (a) { return a.length > 1; });
}

function snapshot_(db, week, user) {
  const lastWeek = db.weeks.length ? db.weeks[db.weeks.length - 1].week_date : '';
  const openWeek = db.weeks.filter(function (w) { return w.status !== 'closed'; })[0];
  week = week || (openWeek ? openWeek.week_date : lastWeek);
  const paidAll = {}, paidWeek = {}, weekEntries = {}, reversed = {};
  db.payments.forEach(function (p) { if (p.reverses_entry_id) reversed[p.reverses_entry_id] = 1; });
  db.payments.forEach(function (p) {
    paidAll[p.loan_id] = (paidAll[p.loan_id] || 0) + p.amount;
    if (p.week_date === week) {
      paidWeek[p.loan_id] = (paidWeek[p.loan_id] || 0) + p.amount;
      if (p.amount > 0 && !reversed[p.entry_id]) (weekEntries[p.loan_id] = weekEntries[p.loan_id] || []).push({ id: p.entry_id, amount: p.amount, mode: p.mode, by: p.entered_by, at: p.entered_at });
    }
  });
  const after = db.settings.overdue_after_weeks;
  const loans = db.loans.filter(function (l) { return l.status === 'open'; }).map(function (l) {
    const bal = round2_(l.payable - (paidAll[l.loan_id] || 0));
    const el = weeksElapsed_(week || lastWeek, l.start_date);
    return { loan_id: l.loan_id, route_id: l.route_id, customer: l.customer, agent: l.agent, phones: phonesOf_(l), weekly_amt: l.weekly_amt,
             balance: bal, elapsed: el, overdue: el !== null && el > after && el < 99 && bal !== 0,
             paid_week: paidWeek[l.loan_id] || 0, entries: weekEntries[l.loan_id] || [] };
  });
  return {
    user: user, week_date: week,
    weeks: db.weeks.map(function (w) { return { week_date: w.week_date, status: w.status }; }),
    next_week: lastWeek ? addDays_(lastWeek, 7) : '',
    routes: routesFor_(db, week), loans: loans, cashbook: week ? cashBook_(db, week) : null,
    doubles: Object.keys(weekEntries).reduce(function (n, id) { return n + dupGroups_(weekEntries[id]).length; }, 0),
    settings: db.settings
  };
}

function loanHistory_(db, loanId) {
  const l = db.loans.filter(function (x) { return x.loan_id === loanId; })[0];
  if (!l) throw new Error('Loan not found');
  const route = db.routes.filter(function (r) { return r.route_id === l.route_id; })[0];
  const pays = db.payments.filter(function (p) { return p.loan_id === loanId; });
  const reversed = {};
  pays.forEach(function (p) { if (p.reverses_entry_id) reversed[p.reverses_entry_id] = 1; });
  const dis = db.dis.filter(function (x) { return x.loan_id === loanId; });
  const lastWeek = db.weeks.length ? db.weeks[db.weeks.length - 1].week_date : '';
  const weekStatus = {};
  db.weeks.forEach(function (w) { weekStatus[w.week_date] = w.status; });
  const known = {};
  pays.forEach(function (p) { known[p.week_date] = 1; });
  db.weeks.forEach(function (w) { if (!l.start_date || w.week_date >= l.start_date) known[w.week_date] = 1; });
  const weekList = Object.keys(known).sort();
  let bal = l.payable;
  const lines = weekList.map(function (wk) {
    const inWeek = pays.filter(function (p) { return p.week_date === wk; });
    const amt = sum_(inWeek, function (p) { return p.amount; });
    bal = round2_(bal - amt);
    return {
      week_date: wk, amount: amt, balance: bal,
      entries: inWeek.filter(function (p) { return p.amount > 0 && !reversed[p.entry_id]; }).map(function (p) {
        return { id: p.entry_id, amount: p.amount, mode: p.mode, by: p.entered_by, at: p.entered_at, imported: String(p.entry_id).indexOf('IMP-') === 0 };
      }),
      reversals: inWeek.filter(function (p) { return p.amount < 0; }).length,
      week_status: weekStatus[wk] || ''
    };
  }).reverse();
  const paid = sum_(pays, function (p) { return p.amount; });
  return {
    loan_id: l.loan_id, customer: l.customer, agent: l.agent, phones: phonesOf_(l), route: route ? route.name : '', route_id: l.route_id,
    suggest_principal: dis.length ? dis[0].adapu : Math.round(l.payable / (1 + db.settings.loan_interest)),
    start_date: l.start_date, weekly_amt: l.weekly_amt, payable: l.payable,
    paid: round2_(paid), balance: round2_(l.payable - paid), status: l.status,
    elapsed: weeksElapsed_(lastWeek, l.start_date),
    given: dis.map(function (x) { return { week_date: x.week_date, adapu: x.adapu, waived: x.waived, charge: round2_(chargeOf_(x, db.settings.charge_pct)) }; }),
    lines: lines
  };
}

function weekRow_(db, week) { return db.weeks.filter(function (w) { return w.week_date === week; })[0]; }
function needOpenWeek_(db, week) {
  const w = weekRow_(db, week);
  if (!w) throw new Error('Week ' + week + ' has not been started');
  if (w.status === 'closed') throw new Error('Week ' + week + ' is closed');
  return w;
}
function loanBalance_(db, loanId) {
  const l = db.loans.filter(function (x) { return x.loan_id === loanId; })[0];
  if (!l) throw new Error('Loan not found');
  return round2_(l.payable - sum_(db.payments.filter(function (p) { return p.loan_id === loanId; }), function (p) { return p.amount; }));
}
function closeCheck_(db, loanId, user) {
  const bal = loanBalance_(db, loanId);
  if (bal > 0.009 && user.role !== 'admin') throw new Error('Only admin can close a loan with a balance of ' + bal);
}
function weekFigures_(op) {
  const o = {};
  ['first_route_opening', 'head_collection', 'head_adapu', 'head_patru', 'head_expense'].forEach(function (k) {
    if (op[k] !== undefined && op[k] !== null) { const n = Number(op[k]); if (!(n >= 0)) throw new Error('Bad ' + k); o[k] = n; }
  });
  if (op.counted_cash !== undefined && op.counted_cash !== null && op.counted_cash !== '') {
    const n = Number(op.counted_cash); if (!(n >= 0)) throw new Error('Bad counted cash'); o.counted_cash = n;
  }
  return o;
}

/**
 * Applies one op to an in-memory db and returns the effects to write to the Sheet.
 * Throws (leaving db unchanged) when the op breaks a rule. The phone and the server both run this.
 */
function applyOp_(db, op, user, at) {
  const id = String(op.entry_id || '');
  if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Bad entry id');
  const fx = [];
  const money = function (v, what) { const n = Number(v); if (!(n > 0) || n > 10000000) throw new Error('Bad ' + what); return n; };
  const loanOf = function (lid) { return db.loans.filter(function (l) { return l.loan_id === lid; })[0]; };
  const rowWeek = function () { if (!isDate_(op.week_date)) throw new Error('Bad week date'); return needOpenWeek_(db, op.week_date); };
  const type = op.type;

  if (type === 'payment') {
    rowWeek();
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Unknown loan');
    if (l.status !== 'open') throw new Error('Loan is closed');
    const amt = money(op.amount, 'amount');
    const row = { entry_id: id, loan_id: l.loan_id, week_date: op.week_date, amount: amt, mode: op.mode === 'upi' ? 'upi' : 'cash', entered_by: user.user_id, entered_at: at, reverses_entry_id: '' };
    db.payments.push(row);
    fx.push({ t: 'append', tab: 'Payments', row: row });

  } else if (type === 'expense') {
    rowWeek();
    if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
    const amt = money(op.amount, 'amount');
    const row = { entry_id: id, route_id: op.route_id, week_date: op.week_date, amount: amt, note: String(op.note || '').slice(0, 200), entered_by: user.user_id, entered_at: at, mode: op.mode === 'upi' ? 'upi' : 'cash' };
    db.exp.push(row);
    fx.push({ t: 'append', tab: 'Expenses', row: row });

  } else if (type === 'loan') {
    rowWeek();
    if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
    const principal = money(op.principal, 'loan amount');
    const customer = String(op.customer || '').trim();
    if (!customer) throw new Error('Customer name needed');
    const s = db.settings;
    const amountOr = function (v, dflt, what) {
      if (v === undefined || v === null || v === '') return round2_(dflt);
      const n = Number(v);
      if (!(n >= 0) || n > 10000000) throw new Error('Bad ' + what);
      return round2_(n);
    };
    const interest = amountOr(op.interest, principal * s.loan_interest, 'interest');
    const charge = amountOr(op.charge, principal * s.charge_pct, 'writing charge');
    const payable = round2_(principal + interest);
    const weekly = Number(op.weekly_amt) > 0 ? Number(op.weekly_amt) : round2_(payable / s.loan_weeks);
    const waived = Math.min(Math.max(Number(op.waived) || 0, 0), charge);
    const closeId = String(op.close_loan_id || '');
    if (closeId) closeCheck_(db, closeId, user);
    const lid = 'N' + id.replace(/[^\w]/g, '').slice(0, 14);
    if (loanOf(lid)) throw new Error('Duplicate loan');
    const loan = { loan_id: lid, route_id: op.route_id, customer: customer, agent: String(op.agent || '').trim(), start_date: op.week_date, weekly_amt: weekly, payable: payable, status: 'open', note: '', phone: cleanPhone_(Array.isArray(op.phones) ? op.phones[0] : op.phone), phone2: (Array.isArray(op.phones) ? op.phones.slice(1) : []).map(cleanPhone_).filter(Boolean).join(',') };
    const dis = { entry_id: id, loan_id: lid, week_date: op.week_date, adapu: principal, waived: waived, charge: charge, entered_by: user.user_id, entered_at: at, adapu_mode: op.adapu_mode === 'upi' ? 'upi' : 'cash', charge_mode: op.charge_mode === 'upi' ? 'upi' : 'cash' };
    db.loans.push(loan);
    db.dis.push(dis);
    fx.push({ t: 'append', tab: 'Loans', row: loan }, { t: 'append', tab: 'LoanDisbursements', row: dis });
    if (closeId) {
      loanOf(closeId).status = 'closed';
      fx.push({ t: 'loanStatus', loan_id: closeId, status: 'closed' });
    }

  } else if (type === 'reverse') {
    if (user.role !== 'admin') throw new Error('Only admin can undo a payment');
    const p = db.payments.filter(function (x) { return x.entry_id === op.target_entry_id; })[0];
    if (!p) throw new Error('Payment not found');
    if (p.amount <= 0) throw new Error('That entry is already an undo');
    needOpenWeek_(db, p.week_date);
    if (db.payments.some(function (x) { return x.reverses_entry_id === p.entry_id; })) throw new Error('Already undone');
    const row = { entry_id: id, loan_id: p.loan_id, week_date: p.week_date, amount: -p.amount, mode: p.mode, entered_by: user.user_id, entered_at: at, reverses_entry_id: p.entry_id };
    db.payments.push(row);
    fx.push({ t: 'append', tab: 'Payments', row: row });

  } else if (type === 'loanStatus') {
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Loan not found');
    const st = op.status === 'closed' ? 'closed' : 'open';
    if (st === 'closed') closeCheck_(db, op.loan_id, user);
    else if (user.role !== 'admin') throw new Error('Only admin can reopen a loan');
    l.status = st;
    fx.push({ t: 'loanStatus', loan_id: l.loan_id, status: st });

  } else if (type === 'loanEdit') {
    const l = loanOf(op.loan_id);
    if (!l) throw new Error('Loan not found');
    // Only the fields that were sent are changed, so two people editing different fields do not undo each other.
    const vals = {};
    if (op.customer !== undefined) {
      const customer = String(op.customer || '').trim();
      if (!customer) throw new Error('Customer name needed');
      vals.customer = customer.slice(0, 80);
    }
    if (op.agent !== undefined) vals.agent = String(op.agent || '').trim().slice(0, 60);
    if (op.weekly_amt !== undefined) {
      const weekly = Number(op.weekly_amt);
      if (!(weekly > 0) || weekly > 10000000) throw new Error('Bad weekly amount');
      vals.weekly_amt = round2_(weekly);
    }
    if (op.route_id !== undefined) {
      if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
      vals.route_id = op.route_id;
    }
    if (op.phones !== undefined) {
      const ph = (Array.isArray(op.phones) ? op.phones : []).map(cleanPhone_).filter(Boolean);
      vals.phone = ph[0] || '';
      vals.phone2 = ph.slice(1).join(',');
    }
    if (!Object.keys(vals).length) throw new Error('Nothing to change');
    Object.assign(l, vals);
    fx.push({ t: 'loanEdit', loan_id: l.loan_id, vals: vals });

  } else if (type === 'routeCash') {
    rowWeek();
    if (!db.routes.some(function (r) { return r.route_id === op.route_id; })) throw new Error('Unknown route');
    const n = Number(op.amount);
    if (op.amount === '' || op.amount === null || op.amount === undefined || !(n >= 0) || n > 100000000) throw new Error('Bad cash in hand');
    db.routecash = db.routecash || [];
    const row = { week_date: op.week_date, route_id: op.route_id, cash_in_hand: n, entered_by: user.user_id, entered_at: at };
    const ex = db.routecash.filter(function (x) { return x.week_date === op.week_date && x.route_id === op.route_id; })[0];
    if (ex) Object.assign(ex, row); else db.routecash.push(row);
    fx.push({ t: 'routeCashSet', row: row });

  } else if (type === 'routeOrder') {
    if (user.role !== 'admin') throw new Error('Only admin can change the route order');
    rowWeek();
    const ids = (Array.isArray(op.order) ? op.order : String(op.order || '').split(',')).map(function (s) { return String(s).trim(); }).filter(Boolean);
    const all = db.routes.map(function (r) { return r.route_id; });
    const seen = {};
    ids.forEach(function (x) { seen[x] = (seen[x] || 0) + 1; });
    if (ids.length !== all.length || all.some(function (x) { return seen[x] !== 1; })) throw new Error('The order must list every route once');
    const row = { week_date: op.week_date, route_ids: ids.join(','), entered_by: user.user_id, entered_at: at };
    db.routeorder = db.routeorder || [];
    const ex = db.routeorder.filter(function (x) { return x.week_date === op.week_date; })[0];
    if (ex) Object.assign(ex, row); else db.routeorder.push(row);
    fx.push({ t: 'routeOrderSet', row: row });

  } else if (type === 'weekStart') {
    const week = op.week_date;
    if (!isDate_(week)) throw new Error('Bad week date');
    if (weekRow_(db, week)) throw new Error('Week already exists');
    const last = db.weeks.length ? db.weeks[db.weeks.length - 1] : null;
    if (last && week <= last.week_date) throw new Error('New week must be after ' + last.week_date);
    if (last && last.status !== 'closed') throw new Error('Close ' + last.week_date + ' first');
    const first = Number(op.first_route_opening);
    if (!(first >= 0)) throw new Error('Enter the opening cash held by the first route');
    const override = last ? null : Number(op.total_opening || 0);
    const w = { week_date: week, total_opening_override: override, first_route_opening: first, head_collection: 0, head_adapu: 0, head_patru: 0, head_expense: 0, counted_cash: null, diff: null, status: 'open', closed_by: '', closed_at: '', note: '' };
    db.weeks.push(w);
    fx.push({ t: 'append', tab: 'Weeks', row: Object.assign({}, w, { total_opening_override: override === null ? '' : override, counted_cash: '', diff: '' }) });

  } else if (type === 'weekSave') {
    const w = rowWeek();
    const figs = weekFigures_(op);
    Object.assign(w, figs);
    if (Object.keys(figs).length) fx.push({ t: 'weekSet', week: op.week_date, vals: figs });

  } else if (type === 'weekClose') {
    const w = rowWeek();
    const figs = weekFigures_(op);
    const old = Object.assign({}, w);
    Object.assign(w, figs);
    try {
      const cb = cashBook_(db, op.week_date);
      if (cb.counted_cash === null) throw new Error('Enter the counted cash first');
      if (op.expected_diff === undefined || op.expected_diff === null) op.expected_diff = cb.diff;
      else if (Math.abs(cb.diff - Number(op.expected_diff)) > 0.009) {
        throw new Error('Totals changed since you counted (difference is now ' + cb.diff + ', you saw ' + op.expected_diff + '). Check the cash book and close again.');
      }
      const note = String(op.note || '').slice(0, 300);
      if (Math.abs(cb.diff) > 0.009 && !note.trim()) throw new Error('Accounts do not tally (' + cb.diff + '). Add a note to close.');
      const vals = Object.assign({}, figs, { diff: cb.diff, status: 'closed', closed_by: user.user_id, closed_at: at, note: note });
      Object.assign(w, vals);
      fx.push({ t: 'weekSet', week: op.week_date, vals: vals });
    } catch (e) { Object.assign(w, old); throw e; }

  } else if (type === 'weekReopen') {
    if (user.role !== 'admin') throw new Error('Only admin can reopen a week');
    if (!isDate_(op.week_date)) throw new Error('Bad week date');
    const w = weekRow_(db, op.week_date);
    if (!w) throw new Error('Week not found');
    if (db.weeks.some(function (x) { return x.week_date > op.week_date; })) throw new Error('Only the latest week can be reopened');
    w.status = 'open'; w.closed_by = ''; w.closed_at = '';
    fx.push({ t: 'weekSet', week: op.week_date, vals: { status: 'open', closed_by: '', closed_at: '' } });

  } else throw new Error('Unknown entry type');
  return fx;
}
