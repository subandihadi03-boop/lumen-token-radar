// Lumen token launch radar: a static page over window.RADAR (data.js, written by main.ts from board.json's rows).
// State lives in the URL hash (tab, p, cls, fam, win, chain, tvl, q, sort, dir) so every view is linkable.
(function () {
  'use strict';
  var R = window.RADAR;
  var $ = function (s) { return document.querySelector(s); };
  if (!R) { document.body.innerHTML = '<p style="padding:40px">data.js is missing: run main.ts first.</p>'; return; }

  var FAM = { vault: 'Vaults & curators', lending: 'Lending & CDP', trading: 'Trading', rwa: 'RWA & payments', infra: 'Chains & infra', other: 'Other' };
  var WIN = { fresh: 'Fresh < 6 mo', prime: 'Prime 6–24 mo', overdue: 'Overdue > 2 y', unknown: 'Unknown age' };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  function money(x) {
    var a = Math.abs(x);
    if (a >= 1e9) return '$' + (x / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (x / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (x / 1e3).toFixed(0) + 'K';
    return '$' + x.toFixed(x < 10 ? 2 : 0);
  }
  function pct(x) { return x == null ? '<span class="num" style="color:var(--dim)">n/a</span>' : '<span class="num ' + (x >= 0 ? 'up' : 'down') + '">' + (x >= 0 ? '+' : '') + x.toFixed(2) + '%</span>'; }
  function age(d) { return d == null ? '—' : d < 60 ? d + 'd' : d < 730 ? Math.round(d / 30.4) + 'mo' : (d / 365).toFixed(1) + 'y'; }
  function famDot(f) { return '<i class="fam" style="background:var(--' + f + ')"></i>'; }

  var rows = R.rows;
  var bySlug = {}; rows.forEach(function (r) { bySlug[r.slug] = r; });
  var maxLog = Math.log10(rows[0].implied_high_usd), minLog = Math.log10(rows[rows.length - 1].implied_low_usd);

  // ---------- state <-> hash ----------
  var S = { tab: 'board', p: '', cls: 'all', fam: [], win: '', chain: '', tvl: '0', q: '', sort: 'rank', dir: 'asc' };
  function readHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    Object.keys(S).forEach(function (k) {
      if (!h.has(k)) return;
      S[k] = k === 'fam' ? h.get(k).split(',').filter(Boolean) : h.get(k);
    });
  }
  function writeHash() {
    var h = new URLSearchParams();
    if (S.tab !== 'board') h.set('tab', S.tab);
    if (S.p) h.set('p', S.p);
    if (S.cls !== 'all') h.set('cls', S.cls);
    if (S.fam.length) h.set('fam', S.fam.join(','));
    ['win', 'chain', 'q'].forEach(function (k) { if (S[k]) h.set(k, S[k]); });
    if (S.tvl !== '0') h.set('tvl', S.tvl);
    if (S.sort !== 'rank') { h.set('sort', S.sort); h.set('dir', S.dir); }
    history.replaceState(null, '', '#' + h.toString());
  }

  // ---------- header + KPIs ----------
  $('#asof').innerHTML = 'Snapshot ' + esc(R.as_of) + ' · DefiLlama · model ' + esc(R.model) + '<br>' + R.protocols + ' protocols read, ' + R.calibration.samples + ' traded tokens calibrate it';
  var total = rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  var watchRows = rows.filter(function (r) { return r.class === 'watchlist'; });
  var primeN = rows.filter(function (r) { return r.window === 'prime'; }).length;
  $('#kpis').innerHTML = [
    ['Pre-token protocols ranked', rows.length, watchRows.length + ' watchlist + ' + (rows.length - watchRows.length) + ' early finds', 'lime'],
    ['Watchlist covered', watchRows.length + ' / ' + R.watchlist, 'every slug the house listed', ''],
    ['Implied value on the board', money(total), 'if each record stays as it is', ''],
    ['Market mcap / TVL', '×' + R.calibration.market.multiple.toFixed(3), 'geometric mean of ' + R.calibration.market.n + ' tokens that trade', ''],
    ['In the prime window', primeN, '6–24 months live, no token yet', '']
  ].map(function (k) { return '<div class="kpi"><div class="k">' + k[0] + '</div><div class="v ' + k[3] + '">' + k[1] + '</div><div class="s">' + k[2] + '</div></div>'; }).join('');

  // ---------- filters ----------
  var chains = {}; rows.forEach(function (r) { r.chains.forEach(function (c) { chains[c] = (chains[c] || 0) + 1; }); });
  var chainList = Object.keys(chains).sort(function (a, b) { return chains[b] - chains[a] || a.localeCompare(b); }).slice(0, 30);
  $('#chain').innerHTML = '<option value="">All chains</option>' + chainList.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + ' (' + chains[c] + ')</option>'; }).join('');
  $('#win').innerHTML = '<option value="">Any age</option>' + Object.keys(WIN).map(function (k) { return '<option value="' + k + '">' + WIN[k] + '</option>'; }).join('');
  $('#tvl').innerHTML = [['0', 'Any'], ['10000000', '$10M+'], ['50000000', '$50M+'], ['100000000', '$100M+'], ['500000000', '$500M+']].map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
  $('#cls').innerHTML = [['all', 'All'], ['watchlist', 'Watchlist'], ['early', 'Early finds']].map(function (o) { return '<button data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('');
  $('#fam').innerHTML = Object.keys(FAM).map(function (f) { return '<button data-v="' + f + '" style="--c:var(--' + f + ')"><i></i>' + FAM[f] + '</button>'; }).join('');

  $('#q').addEventListener('input', function (e) { S.q = e.target.value.trim(); render(); });
  ['win', 'chain', 'tvl'].forEach(function (k) { $('#' + k).addEventListener('change', function (e) { S[k] = e.target.value; render(); }); });
  $('#cls').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { S.cls = b.dataset.v; render(); } });
  $('#fam').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var i = S.fam.indexOf(b.dataset.v); if (i >= 0) S.fam.splice(i, 1); else S.fam.push(b.dataset.v);
    render();
  });
  document.querySelectorAll('.tabs button').forEach(function (b) { b.addEventListener('click', function () { S.tab = b.dataset.tab; render(); }); });

  // ---------- board ----------
  var COLS = [
    ['rank', '#', 'n'], ['name', 'Protocol', ''], ['implied_value_usd', 'Implied value', ''], ['tvl_usd', 'TVL', 'n'],
    ['change_7d', '7d', 'n'], ['age_days', 'No token for', 'n'], ['window', 'Token clock', ''], ['drop_per_1k_usd', 'Drop / $1k', 'n']
  ];
  $('#board thead').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var k = b.dataset.k;
    if (S.sort === k) S.dir = S.dir === 'asc' ? 'desc' : 'asc';
    else { S.sort = k; S.dir = k === 'rank' || k === 'name' ? 'asc' : 'desc'; }
    render();
  });
  $('#board tbody').addEventListener('click', function (e) { var tr = e.target.closest('tr'); if (tr) { S.p = tr.dataset.slug; render(); } });
  $('#board tbody').addEventListener('keydown', function (e) { if (e.key === 'Enter') { var tr = e.target.closest('tr'); if (tr) { S.p = tr.dataset.slug; render(); } } });

  function filtered() {
    var q = S.q.toLowerCase(), minT = +S.tvl;
    return rows.filter(function (r) {
      if (S.cls !== 'all' && r.class !== S.cls) return false;
      if (S.fam.length && S.fam.indexOf(r.family) < 0) return false;
      if (S.win && r.window !== S.win) return false;
      if (S.chain && r.chains.indexOf(S.chain) < 0) return false;
      if (r.tvl_usd < minT) return false;
      if (q && (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ') + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      var x = a[S.sort], y = b[S.sort], d;
      if (x == null && y == null) d = 0; else if (x == null) return 1; else if (y == null) return -1;
      else d = typeof x === 'string' ? x.localeCompare(y) : x - y;
      return (S.dir === 'asc' ? d : -d) || a.rank - b.rank;
    });
  }

  function bandBar(r) {
    var span = maxLog - minLog, L = function (v) { return ((Math.log10(v) - minLog) / span) * 100; };
    return '<div class="band" aria-hidden="true"><span style="left:' + L(r.implied_low_usd).toFixed(1) + '%;right:' + (100 - L(r.implied_high_usd)).toFixed(1) + '%"></span><em style="left:' + L(r.implied_value_usd).toFixed(1) + '%"></em></div>';
  }

  function renderBoard() {
    var list = filtered();
    $('#count').textContent = list.length + ' of ' + rows.length + ' pre-token protocols' + (list.length < rows.length ? ' match the filter' : '') + ' · ranked by implied value';
    $('#board thead').innerHTML = '<tr>' + COLS.map(function (c) {
      var sorted = S.sort === c[0] ? ' aria-sort="' + (S.dir === 'asc' ? 'ascending' : 'descending') + '"' : '';
      return '<th class="' + c[2] + '"' + sorted + '><button data-k="' + c[0] + '">' + c[1] + '</button></th>';
    }).join('') + '</tr>';
    $('#board tbody').innerHTML = list.map(function (r) {
      return '<tr tabindex="0" data-slug="' + esc(r.slug) + '"' + (r.slug === S.p ? ' class="sel"' : '') + '>' +
        '<td class="rk">' + r.rank + '</td>' +
        '<td class="nm"><b>' + esc(r.name) + '</b><span class="tag ' + (r.class === 'watchlist' ? 'watch">watchlist' : 'early">early') + '</span><small>' + famDot(r.family) + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</small></td>' +
        '<td class="val"><span class="num">' + money(r.implied_value_usd) + '</span> <span class="num" style="color:var(--dim);font-size:11px">' + money(r.implied_low_usd) + '–' + money(r.implied_high_usd) + '</span>' + bandBar(r) + '</td>' +
        '<td class="n num">' + money(r.tvl_usd) + '</td>' +
        '<td class="n">' + pct(r.change_7d) + '</td>' +
        '<td class="n num">' + age(r.age_days) + '</td>' +
        '<td><span class="win ' + r.window + '">' + r.window + '</span></td>' +
        '<td class="n num">' + money(r.drop_per_1k_usd) + '</td></tr>';
    }).join('') || '<tr><td colspan="8" style="padding:30px;color:var(--mute)">No protocol matches. Clear a filter.</td></tr>';
  }

  // ---------- detail drawer ----------
  function splitStep(t) {
    var m = t.match(/^(.*?)\s*Cost: (.*?)\s*Time: (.*?)\.?$/);
    return m ? { text: m[1], cost: m[2].replace(/\.$/, ''), time: m[3] } : { text: t, cost: '', time: '' };
  }
  function renderDrawer() {
    var d = $('#drawer'), r = bySlug[S.p];
    if (!r) { d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); return; }
    var m = r.model, K = R.constants, cat = R.calibration.categories[r.category || '(none)'];
    var recomputed = Math.round(r.tvl_usd * m.multiple * m.momentum * m.durability * m.reach);
    var ok = Math.abs(recomputed - r.implied_value_usd) <= 1;
    var steps = r.farm_steps.map(splitStep);
    var capital = 0;
    r.farm_steps.forEach(function (t) { var c = t.match(/Cost: \$([\d,]+) of capital/); if (c) capital = +c[1].replace(/,/g, ''); });
    var hold = (r.farm_steps.join(' ').match(/Hold the position for (\d+) days/) || [])[1] || '—';
    d.innerHTML =
      '<div class="d-top"><div><div class="rk2">Rank ' + r.rank + ' of ' + rows.length + ' · ' + (r.class === 'watchlist' ? 'on the house watchlist' : 'early find below the watchlist') + '</div><h2 id="d-name">' + esc(r.name) + '</h2>' +
      '<p>' + esc(r.category || 'Uncategorised') + ' on ' + esc(r.chains.join(', ')) + '</p><p>Listed ' + esc(r.listed_at || 'unknown') + ' · records no token on DefiLlama</p></div><button class="close" id="close">Close</button></div>' +
      '<div class="d-val"><div class="rng">Implied token value</div><div class="big">' + money(r.implied_value_usd) + '</div><div class="rng">middle-half band ' + money(r.implied_low_usd) + ' – ' + money(r.implied_high_usd) + ' · ' + money(r.drop_per_1k_usd) + ' per $1,000 deposited at a ' + Math.round(K.community_share * 100) + '% depositor share</div></div>' +
      '<h3>How the value is built</h3><table class="wf">' +
      '<tr><td>TVL<span class="why">DefiLlama, ' + esc(R.as_of) + '</span></td><td class="n">' + money(r.tvl_usd) + '</td></tr>' +
      '<tr><td>× category multiple<span class="why">' + esc(r.category || '(none)') + ': ' + (cat && cat.n ? cat.n + ' traded peer' + (cat.n === 1 ? '' : 's') + ' at ×' + cat.own.toFixed(3) + ', shrunk toward ' + esc(FAM[r.family]) : 'no traded peers, uses its family ' + esc(FAM[r.family])) + '</span></td><td class="n">×' + m.multiple.toFixed(4) + '</td></tr>' +
      '<tr><td>× momentum<span class="why">7d TVL ' + (r.change_7d == null ? 'not reported, neutral' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(2) + '%, (1+g)^' + K.momentum_power) + '</span></td><td class="n">×' + m.momentum.toFixed(4) + '</td></tr>' +
      '<tr><td>× durability<span class="why">' + (r.age_days == null ? 'age unknown, read as ' + K.unknown_age_days + ' days' : age(r.age_days) + ' with no token: TVL that stays has proved it') + '</span></td><td class="n">×' + m.durability.toFixed(4) + '</td></tr>' +
      '<tr><td>× reach<span class="why">' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ', +' + Math.round(K.reach_per_ln_chain * 100) + '% per e-fold, cap ×' + K.reach_cap + '</span></td><td class="n">×' + m.reach.toFixed(4) + '</td></tr>' +
      '<tr class="tot"><td>= implied value</td><td class="n">' + money(recomputed) + '</td></tr></table>' +
      '<div class="check">' + (ok ? '<b>✓</b> The page recomputes ' + recomputed.toLocaleString('en-US') + ' from the factors; board.json carries ' + r.implied_value_usd.toLocaleString('en-US') + '.' : 'Recomputed ' + recomputed + ' differs from board.json ' + r.implied_value_usd) + '</div>' +
      '<h3>Farm plan · ' + esc(WIN[r.window]) + ' · on ' + esc(r.farm_chain) + '</h3>' +
      '<div class="totals"><div>Capital at work<b>' + (capital ? money(capital) : '—') + '</b></div><div>Hold<b>' + hold + ' days</b></div><div>Model drop on it<b>' + (capital ? money(r.drop_per_1k_usd * capital / 1000) : '—') + '</b></div></div>' +
      '<ol class="plan">' + steps.map(function (s) {
        return '<li>' + esc(s.text) + (s.cost ? '<div class="meta"><span>cost <b>' + esc(s.cost) + '</b></span><span>time <b>' + esc(s.time) + '</b></span></div>' : '') + '</li>';
      }).join('') + '</ol>';
    d.classList.add('open'); d.setAttribute('aria-hidden', 'false');
    $('#close').addEventListener('click', function () { S.p = ''; render(); });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.p) { S.p = ''; render(); } });

  // ---------- model card ----------
  function scatter() {
    var W = 560, H = 300, P = 36, all = rows.concat([]);
    var xs = all.map(function (r) { return Math.log10(r.tvl_usd); }), ys = all.map(function (r) { return Math.log10(r.implied_value_usd); });
    var x0 = Math.floor(Math.min.apply(0, xs)), x1 = Math.ceil(Math.max.apply(0, xs)), y0 = Math.floor(Math.min.apply(0, ys)), y1 = Math.ceil(Math.max.apply(0, ys));
    var X = function (v) { return P + (v - x0) / (x1 - x0) * (W - P - 30); }, Y = function (v) { return H - P + 10 - (v - y0) / (y1 - y0) * (H - P - 10); };
    var g = '';
    for (var t = x0; t <= x1; t++) g += '<line x1="' + X(t) + '" x2="' + X(t) + '" y1="10" y2="' + (H - P + 10) + '" stroke="#22332d"/><text x="' + X(t) + '" y="' + (H - 8) + '" text-anchor="middle">' + money(Math.pow(10, t)) + '</text>';
    for (t = y0; t <= y1; t++) g += '<line x1="' + P + '" x2="' + (W - 10) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="#22332d"/><text x="' + (P - 4) + '" y="' + (Y(t) + 3) + '" text-anchor="end">' + money(Math.pow(10, t)) + '</text>';
    var mk = Math.log10(R.calibration.market.multiple);
    g += '<line x1="' + X(x0) + '" y1="' + Y(x0 + mk) + '" x2="' + X(x1) + '" y2="' + Y(x1 + mk) + '" stroke="#8aa097" stroke-dasharray="4 4"/>';
    all.forEach(function (r, i) { g += '<circle cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(ys[i]).toFixed(1) + '" r="' + (r.class === 'watchlist' ? 4 : 2.6) + '" fill="var(--' + r.family + ')" fill-opacity="' + (r.class === 'watchlist' ? 0.95 : 0.55) + '"><title>' + esc(r.name) + ': ' + money(r.implied_value_usd) + '</title></circle>'; });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="TVL against implied value, log scales">' + g + '</svg>' +
      '<p class="check">Each dot a ranked protocol (large = watchlist), coloured by family. Dashed line: TVL × the market multiple ×' + R.calibration.market.multiple + '. Dots above it carry a richer category, growth or a longer record.</p>';
  }
  function renderModel() {
    var K = R.constants, C = R.calibration;
    var cats = Object.keys(C.categories).map(function (k) { return C.categories[k]; }).filter(function (c) { return rows.some(function (r) { return (r.category || '(none)') === c.key; }); })
      .sort(function (a, b) { return b.multiple - a.multiple; });
    $('#view-model').innerHTML = '<h2>The value model: ' + esc(R.model) + '</h2><p class="lede">What would the token be worth if the protocol\'s record stayed as it is? The radar prices each pre-token protocol like the tokens that already trade in the same snapshot, then adjusts for its own week and its own record. No protocol is named in the code: one function scores every row.</p>' +
      '<div class="grid2"><div class="card"><h3>Formula</h3><div class="formula">implied = TVL<br>&nbsp;× M(category)  <span style="color:var(--mute)">// mcap/TVL of traded peers, shrunk to family, then market</span><br>&nbsp;× (1 + g7d)^' + K.momentum_power + '  <span style="color:var(--mute)">// g clamped ' + K.momentum_floor + '%…+' + K.momentum_cap + '%</span><br>&nbsp;× (' + K.durability_floor + ' + ' + (1 - K.durability_floor).toFixed(2) + '·(1 − e^(−age/' + K.durability_tau_days + ')))  <span style="color:var(--mute)">// time with no token</span><br>&nbsp;× min(' + K.reach_cap + ', 1 + ' + K.reach_per_ln_chain + '·ln chains)</div>' +
      '<p class="check">Band: the estimate ÷/× e^(' + K.band_z + '·σ) with σ the family\'s spread of log mcap/TVL, the middle half of how traded peers are priced. Shrinkage: a category with n traded peers weighs its own mean n:' + K.shrink_category + ' against its family. Drop per $1k assumes ' + Math.round(K.community_share * 100) + '% of supply to depositors pro rata to TVL.</p>' +
      '<h3 style="margin-top:16px">Families, from ' + C.samples + ' traded tokens</h3><table class="plain"><tr><th>Family</th><th class="n">Traded</th><th class="n">Own ×</th><th class="n">Used ×</th><th class="n">σ log</th></tr>' +
      Object.keys(FAM).map(function (f) { var x = C.families[f]; return '<tr><td>' + famDot(f) + FAM[f] + '</td><td class="n">' + x.n + '</td><td class="n">' + (x.own == null ? '—' : x.own.toFixed(3)) + '</td><td class="n">' + x.multiple.toFixed(3) + '</td><td class="n">' + x.sd_log.toFixed(2) + '</td></tr>'; }).join('') +
      '</table></div><div class="card"><h3>TVL vs implied value</h3>' + scatter() + '</div></div>' +
      '<div class="card" style="margin-top:16px"><h3>Category multiples on the board</h3><table class="plain"><tr><th>Category</th><th class="n">Traded peers</th><th class="n">Peers\' own ×</th><th class="n">Used ×</th><th class="n">Rows</th></tr>' +
      cats.map(function (c) { return '<tr><td>' + esc(c.key) + '</td><td class="n">' + c.n + '</td><td class="n">' + (c.own == null ? '—' : c.own.toFixed(3)) + '</td><td class="n">' + c.multiple.toFixed(3) + '</td><td class="n">' + rows.filter(function (r) { return (r.category || '(none)') === c.key; }).length + '</td></tr>'; }).join('') + '</table></div>';
  }
  function renderTraded() {
    $('#view-traded').innerHTML = '<h2>Already trading: the calibration set</h2><p class="lede">These ' + R.traded.length + ' protocols record a token with a market cap, so they are kept off the board: the market already prices them. Their mcap/TVL ratios are what M(category) is fitted on.</p>' +
      '<div class="card"><table class="plain"><tr><th>Protocol</th><th>Category</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">mcap / TVL</th></tr>' +
      R.traded.slice(0, 60).map(function (t) { return '<tr><td>' + famDot(t.family === 'derivative' ? 'other' : t.family) + esc(t.name) + (t.symbol ? ' <span style="color:var(--dim)">' + esc(t.symbol) + '</span>' : '') + '</td><td>' + esc(t.category || '—') + '</td><td class="n">' + money(t.tvl_usd) + '</td><td class="n">' + money(t.mcap_usd) + '</td><td class="n">×' + t.ratio.toFixed(3) + '</td></tr>'; }).join('') +
      '</table><p class="check">Top 60 by market cap of ' + R.traded.length + '; every one counts in the fit.</p></div>';
  }
  function renderAside() {
    $('#view-aside').innerHTML = '<h2>Set aside: wrapped, bridged and staked products</h2><p class="lede">' + R.aside.length + ' protocols record no token but move, wrap or stake an asset that already trades (the house\'s own test, applied below the floor too). A drop from them would be a bonus on someone else\'s token, so they are not ranked.</p>' +
      '<div class="card"><table class="plain"><tr><th>Protocol</th><th>Why</th><th class="n">TVL</th></tr>' +
      R.aside.map(function (a) { return '<tr><td>' + esc(a.name) + '</td><td style="color:var(--mute)">' + esc(a.why) + '</td><td class="n">' + money(a.tvl_usd) + '</td></tr>'; }).join('') + '</table></div>';
  }

  // ---------- render ----------
  var built = {};
  function render() {
    document.querySelectorAll('.tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === S.tab)); });
    document.querySelectorAll('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + S.tab; });
    $('#kpis').hidden = S.tab !== 'board';
    if (S.tab === 'board') renderBoard();
    else if (!built[S.tab]) { built[S.tab] = 1; ({ model: renderModel, traded: renderTraded, aside: renderAside })[S.tab](); }
    $('#q').value = S.q; $('#win').value = S.win; $('#chain').value = S.chain; $('#tvl').value = S.tvl;
    document.querySelectorAll('#cls button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === S.cls)); });
    document.querySelectorAll('#fam button').forEach(function (b) { b.setAttribute('aria-pressed', String(S.fam.indexOf(b.dataset.v) >= 0)); });
    renderDrawer();
    writeHash();
  }
  readHash();
  render();
  setTimeout(function () { document.body.classList.add('ready'); }, 50); // slide the drawer only after first paint
  window.addEventListener('hashchange', function () { readHash(); render(); });
})();
