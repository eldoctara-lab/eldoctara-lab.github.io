/* Grandmaster Chronicles - evaluation, search, personas, analysis */
(function (root) {
  'use strict';
  var C = root.Chess || (typeof require !== 'undefined' ? require('./engine.js') : null);

  var VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };

  // piece-square tables, white perspective, index 0 = a1
  function flip(t) { var o = new Array(64); for (var i = 0; i < 64; i++) o[i] = t[(7 - (i >> 3)) * 8 + (i & 7)]; return o; }
  var PST_P = [
    0,0,0,0,0,0,0,0,
    5,10,10,-20,-20,10,10,5,
    5,-5,-10,0,0,-10,-5,5,
    0,0,0,20,20,0,0,0,
    5,5,10,25,25,10,5,5,
    10,10,20,30,30,20,10,10,
    50,50,50,50,50,50,50,50,
    0,0,0,0,0,0,0,0];
  var PST_N = [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,0,5,5,0,-20,-40,
    -30,5,10,15,15,10,5,-30,
    -30,0,15,20,20,15,0,-30,
    -30,5,15,20,20,15,5,-30,
    -30,0,10,15,15,10,0,-30,
    -40,-20,0,0,0,0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50];
  var PST_B = [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,5,0,0,0,0,5,-10,
    -10,10,10,10,10,10,10,-10,
    -10,0,10,10,10,10,0,-10,
    -10,5,5,10,10,5,5,-10,
    -10,0,5,10,10,5,0,-10,
    -10,0,0,0,0,0,0,-10,
    -20,-10,-10,-10,-10,-10,-10,-20];
  var PST_R = [
    0,0,0,5,5,0,0,0,
    -5,0,0,0,0,0,0,-5,
    -5,0,0,0,0,0,0,-5,
    -5,0,0,0,0,0,0,-5,
    -5,0,0,0,0,0,0,-5,
    -5,0,0,0,0,0,0,-5,
    5,10,10,10,10,10,10,5,
    0,0,0,0,0,0,0,0];
  var PST_Q = [
    -20,-10,-10,-5,-5,-10,-10,-20,
    -10,0,5,0,0,0,0,-10,
    -10,5,5,5,5,5,0,-10,
    0,0,5,5,5,5,0,-5,
    -5,0,5,5,5,5,0,-5,
    -10,0,5,5,5,5,0,-10,
    -10,0,0,0,0,0,0,-10,
    -20,-10,-10,-5,-5,-10,-10,-20];
  var PST_K = [
    20,30,10,0,0,10,30,20,
    20,20,0,0,0,0,20,20,
    -10,-20,-20,-20,-20,-20,-20,-10,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30];
  var PST_KE = [
    -50,-30,-30,-30,-30,-30,-30,-50,
    -30,-30,0,0,0,0,-30,-30,
    -30,-10,20,30,30,20,-10,-30,
    -30,-10,30,40,40,30,-10,-30,
    -30,-10,30,40,40,30,-10,-30,
    -30,-10,20,30,30,20,-10,-30,
    -30,-20,0,0,0,0,-20,-30,
    -50,-40,-30,-30,-30,-30,-40,-50];
  var TBL = { P: PST_P, N: PST_N, B: PST_B, R: PST_R, Q: PST_Q, K: PST_K };
  var TBLB = {}; for (var kk in TBL) TBLB[kk] = flip(TBL[kk]);
  var TBLKE = PST_KE, TBLKEB = flip(PST_KE);

  function isEnd(st) {
    var q = 0, m = 0;
    for (var i = 0; i < 64; i++) {
      var p = st.b[i]; if (!p) continue;
      var u = p.toUpperCase();
      if (u === 'Q') q++;
      else if (u !== 'K' && u !== 'P') m++;
    }
    return q === 0 || (q <= 1 && m <= 2);
  }

  // returns score from White's point of view
  function evaluate(st, prm) {
    prm = prm || {};
    var wA = prm.aggr || 1, wS = prm.solid || 1, wK = prm.kingS || 1, wM = prm.mob || 1;
    var score = 0, b = st.b, i, p, u, c;
    var end = isEnd(st);
    var wMat = 0, bMat = 0;
    var pawnFilesW = [0,0,0,0,0,0,0,0], pawnFilesB = [0,0,0,0,0,0,0,0];
    var wB = 0, bB = 0, wkSq = -1, bkSq = -1;
    var wPawns = [], bPawns = [];
    for (i = 0; i < 64; i++) {
      p = b[i]; if (!p) continue;
      u = p.toUpperCase(); c = p === u ? 'w' : 'b';
      var v = VAL[u];
      var tbl = c === 'w' ? TBL[u] : TBLB[u];
      if (u === 'K' && end) tbl = c === 'w' ? TBLKE : TBLKEB;
      var ps = tbl[i] * (u === 'K' ? wK : 1);
      if (c === 'w') { score += v + ps; wMat += v; } else { score -= v + ps; bMat += v; }
      if (u === 'B') { if (c === 'w') wB++; else bB++; }
      if (u === 'P') { if (c === 'w') { pawnFilesW[i & 7]++; wPawns.push(i); } else { pawnFilesB[i & 7]++; bPawns.push(i); } }
      if (u === 'K') { if (c === 'w') wkSq = i; else bkSq = i; }
    }
    if (wB >= 2) score += 30 * wS;
    if (bB >= 2) score -= 30 * wS;
    // pawn structure
    for (i = 0; i < 8; i++) {
      if (pawnFilesW[i] > 1) score -= 14 * wS * (pawnFilesW[i] - 1);
      if (pawnFilesB[i] > 1) score += 14 * wS * (pawnFilesB[i] - 1);
      var wl = i > 0 ? pawnFilesW[i - 1] : 0, wr = i < 7 ? pawnFilesW[i + 1] : 0;
      if (pawnFilesW[i] && !wl && !wr) score -= 16 * wS;
      var bl = i > 0 ? pawnFilesB[i - 1] : 0, br = i < 7 ? pawnFilesB[i + 1] : 0;
      if (pawnFilesB[i] && !bl && !br) score += 16 * wS;
    }
    // passed pawns
    function passed(list, enemyFiles, dir) {
      var s = 0;
      for (var j = 0; j < list.length; j++) {
        var sq = list[j], f = sq & 7, r = sq >> 3, ok = true;
        for (var df = -1; df <= 1; df++) {
          var ff = f + df; if (ff < 0 || ff > 7) continue;
          if (enemyFiles[ff]) {
            for (var t = 0; t < 64; t++) { if (b[t] && b[t].toUpperCase() === 'P' && (t & 7) === ff && ((b[t] === 'P') !== (dir > 0))) { var tr = t >> 3; if ((dir > 0 && tr > r) || (dir < 0 && tr < r)) { ok = false; break; } } }
          }
        }
        if (ok) s += (dir > 0 ? (r - 1) : (6 - r)) * 8 * wS;
      }
      return s;
    }
    score += passed(wPawns, pawnFilesB, 1);
    score -= passed(bPawns, pawnFilesW, -1);
    // king safety: pawn shield
    if (!end) {
      function shield(ks, color) {
        if (ks < 0) return 0;
        var f = ks & 7, r = ks >> 3, pen = 0;
        var dir = color === 'w' ? 1 : -1;
        for (var df = -1; df <= 1; df++) {
          var ff = f + df; if (ff < 0 || ff > 7) continue;
          var rr = r + dir;
          if (rr < 0 || rr > 7) continue;
          var pp = b[rr * 8 + ff];
          if (!pp || pp.toUpperCase() !== 'P' || (pp === 'P') !== (color === 'w')) pen += 12;
        }
        return pen;
      }
      score -= shield(wkSq, 'w') * wK;
      score += shield(bkSq, 'b') * wK;
    }
    // aggression: pressure near enemy king
    if (wA !== 1) {
      function near(ks, color) {
        if (ks < 0) return 0;
        var kf = ks & 7, kr = ks >> 3, s = 0;
        for (var j = 0; j < 64; j++) {
          var pp = b[j]; if (!pp || pp.toUpperCase() === 'K') continue;
          if ((pp === pp.toUpperCase()) !== (color === 'w')) continue;
          var df = Math.abs((j & 7) - kf), dr = Math.abs((j >> 3) - kr);
          var d = Math.max(df, dr);
          if (d <= 2) s += (4 - d) * (VAL[pp.toUpperCase()] / 300);
        }
        return s;
      }
      score += (near(bkSq, 'w') - near(wkSq, 'b')) * 6 * wA;
    }
    // mobility: cheap count of attacked squares for knights/bishops
    if (wM !== 1) {
      var mobW = 0, mobB = 0;
      for (i = 0; i < 64; i++) {
        p = b[i]; if (!p) continue;
        u = p.toUpperCase();
        if (u !== 'N' && u !== 'B' && u !== 'R' && u !== 'Q') continue;
        var r0 = i >> 3, f0 = i & 7, cnt = 0;
        var dirs = u === 'N' ? [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]] : (u === 'B' ? [[1,1],[1,-1],[-1,1],[-1,-1]] : (u === 'R' ? [[1,0],[-1,0],[0,1],[0,-1]] : [[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]]));
        for (var dd = 0; dd < dirs.length; dd++) {
          var rr = r0 + dirs[dd][0], ff2 = f0 + dirs[dd][1], lim = u === 'N' ? 1 : 7;
          for (var step = 0; step < lim; step++) {
            if (rr < 0 || rr > 7 || ff2 < 0 || ff2 > 7) break;
            cnt++;
            if (b[rr * 8 + ff2]) break;
            rr += dirs[dd][0]; ff2 += dirs[dd][1];
          }
        }
        if (p === p.toUpperCase()) mobW += cnt; else mobB -= cnt;
      }
      score += (mobW + mobB) * 1.2 * wM;
    }
    score += st.turn === 'w' ? 8 : -8;
    return score;
  }

  // ---------- zobrist ----------
  var ZP = [], ZC = [], ZT = new Int32Array(2), ZE = [];
  (function () {
    var seed = 0x9e3779b9;
    function rnd() { seed ^= seed << 13; seed |= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed |= 0; return seed; }
    var kinds = 'PNBRQKpnbrqk';
    for (var i = 0; i < 12; i++) { var a = []; for (var j = 0; j < 64; j++) a.push(rnd()); ZP.push(a); }
    for (var c = 0; c < 16; c++) ZC.push(rnd());
    ZE.push(rnd());
  })();
  function hashOf(st) {
    var h = 0, b = st.b, map = { P: 0, N: 1, B: 2, R: 3, Q: 4, K: 5, p: 6, n: 7, b: 8, r: 9, q: 10, k: 11 };
    for (var i = 0; i < 64; i++) { var p = b[i]; if (p) h ^= ZP[map[p]][i]; }
    h ^= ZC[st.cast];
    if (st.turn === 'b') h ^= ZE[0];
    if (st.ep >= 0) h ^= (i + st.ep) * 7919 | 0;
    return h | 0;
  }

  var MATE = 100000;
  var TT = new Map();
  var nodes = 0, stopAt = 0, aborted = false;

  function scoreMove(st, m, ttMove, killers, history) {
    if (ttMove && m.from === ttMove.from && m.to === ttMove.to && (m.promo || '') === (ttMove.promo || '')) return 1000000;
    var cap = st.b[m.to], s = 0;
    if (cap) s = 100000 + VAL[cap.toUpperCase()] * 10 - VAL[st.b[m.from].toUpperCase()];
    else if (m.f === 'e') s = 100000 + 100;
    if (m.promo) s += 9000 + VAL[m.promo.toUpperCase()];
    if (!cap) {
      for (var i = 0; i < killers.length; i++) if (killers[i] && killers[i].from === m.from && killers[i].to === m.to) s += 8000 - i * 100;
      var h = history[(m.from << 6) | m.to] || 0;
      s += Math.min(h, 5000);
    }
    return s;
  }

  function quiesce(st, alpha, beta, depth, prm) {
    nodes++;
    if ((nodes & 2047) === 0 && Date.now() > stopAt) { aborted = true; return 0; }
    var stand = evaluate(st, prm);
    if (st.turn === 'b') stand = -stand;
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (depth <= 0) return alpha;
    var caps = C.genMoves(st, true);
    var scored = [];
    for (var i = 0; i < caps.length; i++) scored.push({ m: caps[i], s: scoreMove(st, caps[i], null, [], {}) });
    scored.sort(function (a, b) { return b.s - a.s; });
    for (var j = 0; j < scored.length; j++) {
      var m = scored[j].m, us = st.turn;
      var u = C.makeMove(st, m);
      if (C.inCheck(st, us)) { C.unmakeMove(st, u); continue; }
      var sc = -quiesce(st, -beta, -alpha, depth - 1, prm);
      C.unmakeMove(st, u);
      if (aborted) return 0;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function negamax(st, depth, alpha, beta, prm, ply, killers, history, canNull) {
    nodes++;
    if ((nodes & 1023) === 0 && Date.now() > stopAt) { aborted = true; return 0; }
    var key = hashOf(st);
    var entry = TT.get(key);
    var ttMove = null;
    if (entry) {
      ttMove = entry.move;
      if (entry.depth >= depth) {
        if (entry.flag === 0) return entry.score;
        if (entry.flag === 1 && entry.score >= beta) return entry.score;
        if (entry.flag === 2 && entry.score <= alpha) return entry.score;
      }
    }
    var checked = C.inCheck(st, st.turn);
    if (checked) depth++; // check extension
    if (depth <= 0) return quiesce(st, alpha, beta, 4, prm);
    // null move pruning
    if (canNull && !checked && depth >= 3 && Math.abs(beta) < MATE - 1000) {
      var epSave = st.ep, turnSave = st.turn;
      st.turn = C.opp(st.turn); st.ep = -1;
      var sc0 = -negamax(st, depth - 3, -beta, -beta + 1, prm, ply + 1, killers, history, false);
      st.turn = turnSave; st.ep = epSave;
      if (aborted) return 0;
      if (sc0 >= beta) return beta;
    }
    var moves = C.genMoves(st, false);
    var scored = [];
    for (var i = 0; i < moves.length; i++) scored.push({ m: moves[i], s: scoreMove(st, moves[i], ttMove, killers[ply] || [], history) });
    scored.sort(function (a, b) { return b.s - a.s; });
    var best = -MATE * 2, bestMove = null, legal = 0, origAlpha = alpha;
    for (var j = 0; j < scored.length; j++) {
      var m = scored[j].m, us = st.turn;
      var u = C.makeMove(st, m);
      if (C.inCheck(st, us)) { C.unmakeMove(st, u); continue; }
      legal++;
      var newDepth = depth - 1;
      var reduce = (legal > 3 && depth >= 3 && !checked && !st.b[m.to]);
      var sc = -negamax(st, reduce ? depth - 2 : newDepth, -beta, -alpha, prm, ply + 1, killers, history, true);
      if (aborted) { C.unmakeMove(st, u); return 0; }
      if (reduce && sc > alpha) {
        sc = -negamax(st, newDepth, -beta, -alpha, prm, ply + 1, killers, history, true);
        if (aborted) { C.unmakeMove(st, u); return 0; }
      }
      if (sc > best) { best = sc; bestMove = m; }
      if (sc > alpha) alpha = sc;
      C.unmakeMove(st, u);
      if (alpha >= beta) {
        if (!st.b[m.to]) {
          if (!killers[ply]) killers[ply] = [];
          killers[ply].unshift(m); if (killers[ply].length > 2) killers[ply].pop();
          history[(m.from << 6) | m.to] = (history[(m.from << 6) | m.to] || 0) + depth * depth;
        }
        break;
      }
    }
    if (legal === 0) return checked ? -MATE + ply : 0;
    var flag = best <= origAlpha ? 2 : (best >= beta ? 1 : 0);
    TT.set(key, { depth: depth, score: best, flag: flag, move: bestMove });
    if (TT.size > 400000) TT.clear();
    return best;
  }

  function rootSearch(st, depth, prm) {
    var moves = C.legalMoves(st);
    if (!moves.length) return { move: null, score: 0, line: [] };
    var scored = [], history = {}, killers = [];
    var alpha = -MATE * 2, beta = MATE * 2, best = -MATE * 2, bestMove = moves[0];
    var completed = true;
    var prev = TT.get(hashOf(st));
    var ordered = moves.slice().sort(function (a, b) {
      return scoreMove(st, b, prev ? prev.move : null, [], {}) - scoreMove(st, a, prev ? prev.move : null, [], {});
    });
    for (var i = 0; i < ordered.length; i++) {
      var m = ordered[i], us = st.turn;
      var u = C.makeMove(st, m);
      var sc = -negamax(st, depth - 1, -beta, -alpha, prm, 1, killers, history, true);
      C.unmakeMove(st, u);
      if (aborted) { completed = false; break; }
      scored.push({ m: m, s: sc });
      if (sc > best) { best = sc; bestMove = m; }
      if (sc > alpha) alpha = sc;
    }
    scored.sort(function (a, b) { return b.s - a.s; });
    return { move: bestMove, score: best, all: scored, completed: completed };
  }

  // public: think(state, opts) -> {move, score, depth, ms}
  function think(st, opts) {
    opts = opts || {};
    var prm = opts.persona || {};
    var maxDepth = opts.depth || 3;
    var timeMs = opts.timeMs || 500;
    TT = new Map();
    nodes = 0; aborted = false;
    stopAt = Date.now() + timeMs;
    var best = null, bestScore = 0, reached = 0;
    var t0 = Date.now();
    // opening book
    if (opts.book !== false && st.full <= 10) {
      var bk = bookMove(st, opts.seed || 0);
      if (bk) return { move: bk, score: 0, depth: 0, ms: Date.now() - t0, book: true };
    }
    for (var d = 1; d <= maxDepth; d++) {
      var r = rootSearch(st, d, prm);
      if (aborted || !r.completed) {
        if (!best && r.move) { best = r.move; bestScore = r.score; reached = d; }
        break;
      }
      if (r.move) { best = r.move; bestScore = r.score; reached = d; }
      if (Math.abs(bestScore) > MATE - 1000) break;
      if (Date.now() > stopAt) break;
    }
    // persona randomness / blunders
    if (best && opts.randomness) {
      var moves = C.legalMoves(st), scored = [];
      for (var i = 0; i < moves.length; i++) {
        var u = C.makeMove(st, moves[i]);
        var e = -evaluate(st, prm);
        C.unmakeMove(st, u);
        scored.push({ m: moves[i], s: e });
      }
      scored.sort(function (a, b) { return b.s - a.s; });
      if (Math.random() < (opts.blunderChance || 0) && scored.length > 1) {
        var pick = 1 + Math.floor(Math.random() * Math.min(4, scored.length - 1));
        best = scored[pick].m;
      } else if (Math.random() < opts.randomness) {
        var near = scored.filter(function (x) { return x.s >= scored[0].s - (opts.randomWindow || 40); });
        best = near[Math.floor(Math.random() * near.length)].m;
      }
    }
    return { move: best, score: bestScore, depth: reached, ms: Date.now() - t0, nodes: nodes };
  }

  // small opening book (uci lines from the standard start)
  var BOOK = [
    ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7'],
    ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6'],
    ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'],
    ['e2e4', 'c7c5', 'b1c3', 'b8c6', 'g2g3', 'g7g6', 'f1g2', 'f8g7', 'd2d3', 'd7d6'],
    ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5', 'f8e7', 'e2e3', 'e8g8'],
    ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4', 'd7d6', 'g1f3', 'e8g8'],
    ['d2d4', 'd7d5', 'c2c4', 'c7c6', 'g1f3', 'g8f6', 'b1c3', 'd5c4', 'a2a4', 'c8f5'],
    ['c2c4', 'e7e5', 'b1c3', 'g8f6', 'g2g3', 'd7d5', 'c4d5', 'f6d5', 'f1g2', 'd5b6'],
    ['g1f3', 'g8f6', 'g2g3', 'g7g6', 'f1g2', 'f8g7', 'e1g1', 'e8g8', 'd2d3', 'd7d6'],
    ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'g8f6', 'c1g5', 'f8e7', 'e4e5', 'f6d7']
  ];
  function bookMove(st, seed) {
    var history = st._moves || null;
    if (!history) return null;
    var cands = [];
    for (var i = 0; i < BOOK.length; i++) {
      var line = BOOK[i];
      if (line.length <= history.length) continue;
      var ok = true;
      for (var j = 0; j < history.length; j++) if (line[j] !== history[j]) { ok = false; break; }
      if (!ok) continue;
      var m = C.uciToMove(st, line[history.length]);
      if (m) cands.push(m);
    }
    if (!cands.length) return null;
    if (Math.random() < 0.25) return null;
    return cands[Math.floor(Math.random() * cands.length)];
  }

  // fast static eval for the bar, White's perspective
  function quickEval(st) { return evaluate(st, { aggr: 1, solid: 1, kingS: 1, mob: 1 }); }

  var PERSONAS = {
    attacker: { id: 'attacker', name: 'Bastion the Aggressor', icon: '♞', aggr: 2.0, solid: 0.7, kingS: 0.6, mob: 1.2, depth: 3, timeMs: 700, blunderChance: 0.06, randomWindow: 60, blurb: 'Attacks first, asks questions later.' },
    defender: { id: 'defender', name: 'The Fortress', icon: '♜', aggr: 0.6, solid: 1.8, kingS: 1.7, mob: 0.9, depth: 3, timeMs: 800, blunderChance: 0.03, randomWindow: 30, blurb: 'Trades nothing for free, ever.' },
    trickster: { id: 'trickster', name: 'Sable the Trickster', icon: '♝', aggr: 1.3, solid: 0.9, kingS: 0.9, mob: 1.1, depth: 3, timeMs: 600, blunderChance: 0.14, randomWindow: 90, blurb: 'Plays the move you forgot to calculate.' },
    technician: { id: 'technician', name: 'Vera the Technician', icon: '♛', aggr: 0.8, solid: 1.5, kingS: 1.2, mob: 1.0, depth: 4, timeMs: 1100, blunderChance: 0.02, randomWindow: 15, blurb: 'Grinds every endgame to dust.' },
    grandmaster: { id: 'grandmaster', name: 'Grandmaster Ash', icon: '♚', aggr: 1.1, solid: 1.2, kingS: 1.2, mob: 1.1, depth: 5, timeMs: 1800, blunderChance: 0, randomWindow: 0, blurb: 'Calculates the whole board, twice.' },
    adaptive: { id: 'adaptive', name: 'The Mirror', icon: '◎', aggr: 1.1, solid: 1.1, kingS: 1.1, mob: 1.0, depth: 3, timeMs: 800, blunderChance: 0.05, randomWindow: 40, blurb: 'Matches your strength, then a little more.' }
  };

  // classification of a played move against the best
  function classify(lossCp, isBest, sacrifice) {
    if (isBest) return sacrifice ? 'brilliant' : 'best';
    if (lossCp < 35) return 'excellent';
    if (lossCp < 80) return 'good';
    if (lossCp < 160) return 'inaccuracy';
    if (lossCp < 320) return 'mistake';
    return 'blunder';
  }

  var api = {
    evaluate: evaluate, quickEval: quickEval, think: think, PERSONAS: PERSONAS,
    classify: classify, VAL: VAL, MATE: MATE
  };
  root.AI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
