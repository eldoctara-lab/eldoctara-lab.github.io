/* Grandmaster Chronicles - chess rules engine (0..63, rank-major, a1=0) */
(function (root) {
  'use strict';
  var W = 'w', B = 'b';
  var FILES = 'abcdefgh';
  function idx(r, f) { return r * 8 + f; }
  function rankOf(i) { return i >> 3; }
  function fileOf(i) { return i & 7; }
  function sqName(i) { return FILES[fileOf(i)] + (rankOf(i) + 1); }
  function sqIndex(s) {
    var f = FILES.indexOf(s[0]), r = parseInt(s[1], 10) - 1;
    if (f < 0 || r < 0 || r > 7) return -1;
    return idx(r, f);
  }
  function colorOf(p) { return p ? (p === p.toUpperCase() ? 'w' : 'b') : null; }
  function opp(c) { return c === 'w' ? 'b' : 'w'; }

  var START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  var KN = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
  var BD = [[1,1],[1,-1],[-1,1],[-1,-1]];
  var RD = [[1,0],[-1,0],[0,1],[0,-1]];
  var KD = BD.concat(RD);

  function newState(fen) {
    var st = { b: new Array(64).fill(''), turn: 'w', cast: 0, ep: -1, half: 0, full: 1, rf: { w: [0, 7], b: [0, 7] } };
    if (fen) setFEN(st, fen);
    return st;
  }

  function setFEN(st, fen) {
    var parts = String(fen).trim().split(/\s+/);
    var rows = parts[0].split('/');
    st.b = new Array(64).fill('');
    for (var r = 0; r < 8; r++) {
      var row = rows[7 - r] || '';
      var f = 0;
      for (var i = 0; i < row.length; i++) {
        var ch = row[i];
        if (/\d/.test(ch)) f += parseInt(ch, 10);
        else { if (f < 8) st.b[idx(r, f)] = ch; f++; }
      }
    }
    st.turn = parts[1] === 'b' ? 'b' : 'w';
    var c = parts[2] || '-';
    st.cast = 0;
    if (c.indexOf('K') >= 0) st.cast |= 1;
    if (c.indexOf('Q') >= 0) st.cast |= 2;
    if (c.indexOf('k') >= 0) st.cast |= 4;
    if (c.indexOf('q') >= 0) st.cast |= 8;
    st.ep = (parts[3] && parts[3] !== '-') ? sqIndex(parts[3]) : -1;
    st.half = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
    st.full = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
    st.rf = { w: [0, 7], b: [0, 7] };
    return st;
  }

  function toFEN(st) {
    var out = '';
    for (var r = 7; r >= 0; r--) {
      var empty = 0;
      for (var f = 0; f < 8; f++) {
        var p = st.b[idx(r, f)];
        if (!p) empty++;
        else { if (empty) { out += empty; empty = 0; } out += p; }
      }
      if (empty) out += empty;
      if (r > 0) out += '/';
    }
    var c = '';
    if (st.cast & 1) c += (st.rf.w[1] === 7 ? 'K' : FILES[st.rf.w[1]].toUpperCase());
    if (st.cast & 2) c += (st.rf.w[0] === 0 ? 'Q' : FILES[st.rf.w[0]].toUpperCase());
    if (st.cast & 4) c += (st.rf.b[1] === 7 ? 'k' : FILES[st.rf.b[1]]);
    if (st.cast & 8) c += (st.rf.b[0] === 0 ? 'q' : FILES[st.rf.b[0]]);
    return out + ' ' + st.turn + ' ' + (c || '-') + ' ' + (st.ep >= 0 ? sqName(st.ep) : '-') + ' ' + st.half + ' ' + st.full;
  }

  function clone(st) {
    return { b: st.b.slice(), turn: st.turn, cast: st.cast, ep: st.ep, half: st.half, full: st.full,
      rf: { w: st.rf.w.slice(), b: st.rf.b.slice() } };
  }

  function isAttacked(st, sq, by) {
    var b = st.b, r = rankOf(sq), f = fileOf(sq), i, rr, ff, p;
    // pawns
    var pr = by === 'w' ? r - 1 : r + 1;
    if (pr >= 0 && pr < 8) {
      if (f > 0) { p = b[idx(pr, f - 1)]; if (p && colorOf(p) === by && p.toUpperCase() === 'P') return true; }
      if (f < 7) { p = b[idx(pr, f + 1)]; if (p && colorOf(p) === by && p.toUpperCase() === 'P') return true; }
    }
    // knights
    for (i = 0; i < 8; i++) {
      rr = r + KN[i][0]; ff = f + KN[i][1];
      if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
      p = b[idx(rr, ff)];
      if (p && colorOf(p) === by && p.toUpperCase() === 'N') return true;
    }
    // king
    for (i = 0; i < 8; i++) {
      rr = r + KD[i][0]; ff = f + KD[i][1];
      if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
      p = b[idx(rr, ff)];
      if (p && colorOf(p) === by && p.toUpperCase() === 'K') return true;
    }
    // sliders
    for (i = 0; i < 4; i++) {
      var d = RD[i], rr2 = r + d[0], ff2 = f + d[1];
      while (rr2 >= 0 && rr2 < 8 && ff2 >= 0 && ff2 < 8) {
        p = b[idx(rr2, ff2)];
        if (p) {
          if (colorOf(p) === by) { var u = p.toUpperCase(); if (u === 'R' || u === 'Q') return true; }
          break;
        }
        rr2 += d[0]; ff2 += d[1];
      }
    }
    for (i = 0; i < 4; i++) {
      var d2 = BD[i], rr3 = r + d2[0], ff3 = f + d2[1];
      while (rr3 >= 0 && rr3 < 8 && ff3 >= 0 && ff3 < 8) {
        p = b[idx(rr3, ff3)];
        if (p) {
          if (colorOf(p) === by) { var u2 = p.toUpperCase(); if (u2 === 'B' || u2 === 'Q') return true; }
          break;
        }
        rr3 += d2[0]; ff3 += d2[1];
      }
    }
    return false;
  }

  function kingSquare(st, color) {
    var k = color === 'w' ? 'K' : 'k';
    for (var i = 0; i < 64; i++) if (st.b[i] === k) return i;
    return -1;
  }

  function inCheck(st, color) {
    var ks = kingSquare(st, color);
    if (ks < 0) return false;
    return isAttacked(st, ks, opp(color));
  }

  // pseudo-legal moves; flags: 'n' normal, 'c' capture, 'd' double pawn, 'e' en passant, 'p' promotion, 'k' castle kingside, 'q' castle queenside
  function genMoves(st, capturesOnly) {
    var b = st.b, us = st.turn, them = opp(us), out = [], i, rr, ff, p, t, d;
    for (var from = 0; from < 64; from++) {
      p = b[from];
      if (!p || colorOf(p) !== us) continue;
      var u = p.toUpperCase(), r = rankOf(from), f = fileOf(from);
      if (u === 'P') {
        var dir = us === 'w' ? 1 : -1;
        var startRank = us === 'w' ? 1 : 6;
        var promoRank = us === 'w' ? 7 : 0;
        var one = idx(r + dir, f);
        if (r + dir >= 0 && r + dir < 8 && !b[one]) {
          if (r + dir === promoRank) {
            if (!capturesOnly) { out.push({ from: from, to: one, promo: 'q', f: 'p' }); out.push({ from: from, to: one, promo: 'r', f: 'p' }); out.push({ from: from, to: one, promo: 'b', f: 'p' }); out.push({ from: from, to: one, promo: 'n', f: 'p' }); }
          } else if (!capturesOnly) {
            out.push({ from: from, to: one, f: 'n' });
            if (r === startRank) {
              var two = idx(r + 2 * dir, f);
              if (!b[two]) out.push({ from: from, to: two, f: 'd' });
            }
          }
        }
        for (var s = -1; s <= 1; s += 2) {
          ff = f + s; rr = r + dir;
          if (ff < 0 || ff > 7 || rr < 0 || rr > 7) continue;
          t = idx(rr, ff);
          var q = b[t];
          if (q && colorOf(q) === them) {
            if (rr === promoRank) { out.push({ from: from, to: t, promo: 'q', f: 'p' }); out.push({ from: from, to: t, promo: 'r', f: 'p' }); out.push({ from: from, to: t, promo: 'b', f: 'p' }); out.push({ from: from, to: t, promo: 'n', f: 'p' }); }
            else out.push({ from: from, to: t, f: 'c' });
          } else if (!q && t === st.ep) {
            out.push({ from: from, to: t, f: 'e' });
          }
        }
      } else if (u === 'N' || u === 'K') {
        var deltas = u === 'N' ? KN : KD;
        for (i = 0; i < 8; i++) {
          rr = r + deltas[i][0]; ff = f + deltas[i][1];
          if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
          t = idx(rr, ff); q = b[t];
          if (!q) { if (!capturesOnly) out.push({ from: from, to: t, f: 'n' }); }
          else if (colorOf(q) === them) out.push({ from: from, to: t, f: 'c' });
        }
        if (u === 'K' && !capturesOnly) {
          var homeRank = us === 'w' ? 0 : 7;
          if (r === homeRank && !isAttacked(st, from, them)) {
            var kSide = us === 'w' ? 1 : 4, qSide = us === 'w' ? 2 : 8;
            var rookChar = us === 'w' ? 'R' : 'r';
            var b0 = homeRank * 8;
            if (st.cast & kSide) {
              var rfk = st.rf[us][1];
              if (b[b0 + rfk] === rookChar && canCastle(st, us, from, b0 + 6, b0 + rfk, b0 + 5, them)) out.push({ from: from, to: b0 + 6, f: 'k' });
            }
            if (st.cast & qSide) {
              var rfq = st.rf[us][0];
              if (b[b0 + rfq] === rookChar && canCastle(st, us, from, b0 + 2, b0 + rfq, b0 + 3, them)) out.push({ from: from, to: b0 + 2, f: 'q' });
            }
          }
        }
      } else {
        var dirs = u === 'B' ? BD : (u === 'R' ? RD : KD);
        for (i = 0; i < dirs.length; i++) {
          d = dirs[i]; rr = r + d[0]; ff = f + d[1];
          while (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) {
            t = idx(rr, ff); q = b[t];
            if (!q) { if (!capturesOnly) out.push({ from: from, to: t, f: 'n' }); }
            else { if (colorOf(q) === them) out.push({ from: from, to: t, f: 'c' }); break; }
            rr += d[0]; ff += d[1];
          }
        }
      }
    }
    return out;
  }

  function canCastle(st, us, kFrom, kTo, rFrom, rTo, them) {
    var b = st.b, s1, t1;
    if (kFrom !== kTo) {
      var step = kTo > kFrom ? 1 : -1;
      for (s1 = kFrom; s1 !== kTo + step; s1 += step) {
        if (s1 === rFrom || s1 === kFrom) continue;
        if (b[s1]) return false;
      }
    }
    if (rFrom !== rTo) {
      var step2 = rTo > rFrom ? 1 : -1;
      for (t1 = rFrom + step2; t1 !== rTo + step2; t1 += step2) {
        if (t1 === kFrom) continue;
        if (b[t1]) return false;
      }
    }
    if (kFrom !== kTo) {
      var step3 = kTo > kFrom ? 1 : -1;
      for (s1 = kFrom; s1 !== kTo + step3; s1 += step3) {
        if (isAttacked(st, s1, them)) return false;
      }
    } else if (isAttacked(st, kFrom, them)) return false;
    return true;
  }

  var CAST_MASK = new Int8Array(64).fill(-1);
  CAST_MASK[0] = 2; CAST_MASK[7] = 1; CAST_MASK[4] = 3;
  CAST_MASK[56] = 8; CAST_MASK[63] = 4; CAST_MASK[60] = 12;

  function makeMove(st, m) {
    var u = {
      from: m.from, to: m.to, piece: st.b[m.from], cap: st.b[m.to], promo: m.promo || '',
      cast: st.cast, ep: st.ep, half: st.half, full: st.full, f: m.f
    };
    var b = st.b, us = colorOf(u.piece), them = opp(us), p = u.piece, up = p.toUpperCase();
    var backRank = us === 'w' ? 0 : 56;
    if (m.f === 'k' || m.f === 'q') {
      var rFrom = backRank + st.rf[us][m.f === 'k' ? 1 : 0];
      var rTo = backRank + (m.f === 'k' ? 5 : 3);
      u.rFrom = rFrom; u.rTo = rTo;
      b[m.from] = ''; b[rFrom] = '';
      b[m.to] = p; b[rTo] = us === 'w' ? 'R' : 'r';
    } else {
      b[m.to] = m.promo ? (us === 'w' ? m.promo.toUpperCase() : m.promo.toLowerCase()) : p;
      b[m.from] = '';
    }
    if (m.f === 'e') {
      b[us === 'w' ? m.to - 8 : m.to + 8] = '';
    }
    if (RULES.atomic && (u.cap || m.f === 'e')) {
      u.blast = explode(st, m.to);
    }
    if (up === 'K') st.cast &= us === 'w' ? ~3 : ~12;
    else if (up === 'R') {
      if (m.from === backRank + st.rf[us][1]) st.cast &= ~(us === 'w' ? 1 : 4);
      if (m.from === backRank + st.rf[us][0]) st.cast &= ~(us === 'w' ? 2 : 8);
    }
    if (u.cap && u.cap.toUpperCase() === 'R') {
      var tb = them === 'w' ? 0 : 56;
      if (m.to === tb + st.rf[them][1]) st.cast &= ~(them === 'w' ? 1 : 4);
      if (m.to === tb + st.rf[them][0]) st.cast &= ~(them === 'w' ? 2 : 8);
    }
    st.ep = -1;
    if (m.f === 'd') st.ep = us === 'w' ? m.from + 8 : m.from - 8;
    st.half = (up === 'P' || u.cap || m.f === 'e') ? 0 : st.half + 1;
    if (us === 'b') st.full++;
    st.turn = them;
    return u;
  }

  function unmakeMove(st, u) {
    var b = st.b, us = colorOf(u.piece), them = opp(us);
    st.turn = us;
    st.cast = u.cast; st.ep = u.ep; st.half = u.half; st.full = u.full;
    if (u.blast) {
      for (var bi = 0; bi < u.blast.length; bi++) b[u.blast[bi][0]] = u.blast[bi][1];
    }
    if (u.f === 'k' || u.f === 'q') {
      b[u.rTo] = '';
      b[u.rFrom] = us === 'w' ? 'R' : 'r';
      b[u.to] = '';
      b[u.from] = u.piece;
      b[u.rFrom] = us === 'w' ? 'R' : 'r';
    } else {
      b[u.from] = u.piece;
      b[u.to] = u.cap || '';
    }
    if (u.f === 'e') {
      b[us === 'w' ? u.to - 8 : u.to + 8] = us === 'w' ? 'p' : 'P';
      b[u.to] = '';
    }
  }

  function legalMoves(st) {
    var pseudo = genMoves(st, false), out = [];
    var us = st.turn;
    for (var i = 0; i < pseudo.length; i++) {
      var u = makeMove(st, pseudo[i]);
      var ok;
      if (RULES.atomic) ok = kingSquare(st, us) >= 0 && !inCheck(st, us);
      else ok = !inCheck(st, us);
      if (ok) out.push(pseudo[i]);
      unmakeMove(st, u);
    }
    return out;
  }

  function findMove(st, from, to, promo) {
    var ms = legalMoves(st);
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].from === from && ms[i].to === to) {
        if (ms[i].promo) { if (!promo || promo === ms[i].promo) return ms[i]; }
        else return ms[i];
      }
    }
    return null;
  }

  function moveToUCI(m) {
    return sqName(m.from) + sqName(m.to) + (m.promo || '');
  }
  function uciToMove(st, uci) {
    if (!uci || uci.length < 4) return null;
    var from = sqIndex(uci.slice(0, 2)), to = sqIndex(uci.slice(2, 4)), promo = uci.length > 4 ? uci[4].toLowerCase() : '';
    return findMove(st, from, to, promo);
  }

  function san(st, m, legal) {
    var ms = legal || legalMoves(st);
    var p = st.b[m.from], up = p.toUpperCase();
    var isCap = !!st.b[m.to] || m.f === 'e';
    var s = '';
    if (m.f === 'k') s = 'O-O';
    else if (m.f === 'q') s = 'O-O-O';
    else {
      if (up === 'P') {
        if (isCap) s = FILES[fileOf(m.from)] + 'x' + sqName(m.to);
        else s = sqName(m.to);
        if (m.promo) s += '=' + m.promo.toUpperCase();
      } else {
        var amb = ms.filter(function (x) { return x.from !== m.from && st.b[x.from] === p && x.to === m.to; });
        var dis = '';
        if (amb.length) {
          var sameFile = amb.some(function (x) { return fileOf(x.from) === fileOf(m.from); });
          var sameRank = amb.some(function (x) { return rankOf(x.from) === rankOf(m.from); });
          if (!sameFile) dis = FILES[fileOf(m.from)];
          else if (!sameRank) dis = String(rankOf(m.from) + 1);
          else dis = sqName(m.from);
        }
        s = up + dis + (isCap ? 'x' : '') + sqName(m.to);
      }
    }
    var u = makeMove(st, m);
    if (inCheck(st, st.turn)) {
      s += legalMoves(st).length === 0 ? '#' : '+';
    }
    unmakeMove(st, u);
    return s;
  }

  function insufficient(st) {
    var pieces = [], bishops = [];
    for (var i = 0; i < 64; i++) {
      var p = st.b[i];
      if (!p) continue;
      var u = p.toUpperCase();
      if (u === 'P' || u === 'R' || u === 'Q') return false;
      pieces.push(u);
      if (u === 'B') bishops.push((rankOf(i) + fileOf(i)) % 2);
    }
    if (pieces.length <= 2) return true; // K vs K, K+minor vs K
    if (pieces.length === 3 && (pieces.indexOf('B') >= 0 || pieces.indexOf('N') >= 0)) return true;
    if (pieces.length === 4 && bishops.length === 2 && bishops[0] === bishops[1]) return true;
    return false;
  }

  function posKey(st) {
    return st.b.join('') + st.turn + st.cast + ',' + st.ep;
  }

  // result: {over:bool, reason:'checkmate'|'stalemate'|'fifty'|'repetition'|'material'|'resign'|'draw'|'timeout', winner:'w'|'b'|null}
  function status(st, keys) {
    if (kingSquare(st, 'w') < 0) return { over: true, reason: 'atomic', winner: 'b' };
    if (kingSquare(st, 'b') < 0) return { over: true, reason: 'atomic', winner: 'w' };
    var ms = legalMoves(st);
    if (ms.length === 0) {
      if (inCheck(st, st.turn)) return { over: true, reason: 'checkmate', winner: opp(st.turn) };
      return { over: true, reason: 'stalemate', winner: null };
    }
    if (st.half >= 100) return { over: true, reason: 'fifty', winner: null };
    if (insufficient(st)) return { over: true, reason: 'material', winner: null };
    if (keys && keys.length) {
      var k = posKey(st), n = 0;
      for (var i = 0; i < keys.length; i++) if (keys[i] === k) n++;
      if (n >= 3) return { over: true, reason: 'repetition', winner: null };
    }
    return { over: false, reason: '', winner: null, check: inCheck(st, st.turn) };
  }

  // ---------------- rule switches (atomic) ----------------
  var RULES = { atomic: false };
  function setRules(r) { RULES.atomic = !!(r && r.atomic); }

  function explode(st, sq) {
    var gone = [];
    for (var dr = -1; dr <= 1; dr++) {
      for (var df = -1; df <= 1; df++) {
        var r = rankOf(sq) + dr, f = fileOf(sq) + df;
        if (r < 0 || r > 7 || f < 0 || f > 7) continue;
        var i = idx(r, f);
        var p = st.b[i];
        if (!p) continue;
        if (p.toUpperCase() === 'P') continue;
        gone.push([i, p]);
        st.b[i] = '';
      }
    }
    return gone;
  }

  function start960(rnd) {
    rnd = rnd || Math.random;
    var b = new Array(8).fill('');
    var dark = [0, 2, 4, 6], light = [1, 3, 5, 7];
    b[dark[Math.floor(rnd() * 4)]] = 'B';
    b[light[Math.floor(rnd() * 4)]] = 'B';
    var empty = [];
    for (var i = 0; i < 8; i++) if (!b[i]) empty.push(i);
    var pick = function () { return empty.splice(Math.floor(rnd() * empty.length), 1)[0]; };
    b[pick()] = 'Q';
    b[pick()] = 'N';
    b[pick()] = 'N';
    b[empty[0]] = 'R'; b[empty[1]] = 'K'; b[empty[2]] = 'R';
    var back = b.join('');
    return {
      fen: back.toLowerCase() + '/pppppppp/8/8/8/8/PPPPPPPP/' + back + ' w KQkq - 0 1',
      rf: [empty[0], empty[2]]
    };
  }

  function newState960(rnd) {
    var s960 = start960(rnd);
    var st = newState(s960.fen);
    st.rf = { w: s960.rf.slice(), b: s960.rf.slice() };
    st.cast = 15;
    return st;
  }

  var api = {
    W: W, B: B, FILES: FILES, START_FEN: START_FEN,
    idx: idx, rankOf: rankOf, fileOf: fileOf, sqName: sqName, sqIndex: sqIndex, colorOf: colorOf, opp: opp,
    newState: newState, setFEN: setFEN, toFEN: toFEN, clone: clone,
    genMoves: genMoves, legalMoves: legalMoves, makeMove: makeMove, unmakeMove: unmakeMove,
    isAttacked: isAttacked, inCheck: inCheck, kingSquare: kingSquare, findMove: findMove,
    moveToUCI: moveToUCI, uciToMove: uciToMove, san: san, status: status, posKey: posKey, insufficient: insufficient,
    setRules: setRules, start960: start960, newState960: newState960
  };
  root.Chess = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
