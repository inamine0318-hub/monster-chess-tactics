// 画面表示の自動テスト（ブラウザで実際に開いて確かめる）。実行: npm run test:ui
// - プレイ中に盤面が上下に動かないこと（駒を選ぶ・動かす・必殺技・お知らせが出入りしても）
// - 手番の案内・ターン表示・必殺ゲージが、どの画面幅でも高さ一定で、文字が切れたり画面外にはみ出したりしないこと
// - 「≡ メニュー」とステージ紹介カードの開け閉め
// Chrome（または Edge）が必要。場所は環境変数 CHROME_PATH で指定できる。見つからなければテストは飛ばす。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);
const CHROME = CANDIDATES.find(p => fs.existsSync(p));
const PAGE = pathToFileURL(path.join(__dirname, '..', '..', 'index.html')).href;
const PHONES = [[360, 740], [390, 844], [430, 932]];

let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) { /* 未インストールなら飛ばす */ }
const skip = !chromium ? 'playwright-core が入っていない（npm install を実行）' : !CHROME ? 'Chrome が見つからない（CHROME_PATH を指定）' : false;

async function withPage(width, height, fn){
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 500, hasTouch: width < 500 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    await page.goto(PAGE);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('mct.tutorialSeen', '1'); });
    await page.reload();
    await fn(page);
    assert.deepEqual(errors, [], 'ページでエラーが出た');
  } finally { await browser.close(); }
}

// 冒険モード第1章を始める（盤面画面を開く）
async function startGame(page){
  await page.waitForTimeout(300);
  await page.click('#splash');
  await page.waitForTimeout(500);
  await page.click('#title .mode button[data-mode="campaign"]');
  await page.click('#btnBoard');
  await page.waitForTimeout(300);
  await page.click('.chapter-card[data-chapter="0"]');
  await page.waitForTimeout(300);
  await page.click('#btnArmyOk');
  await page.waitForTimeout(700);
  // 始めに出るステージ紹介カードを閉じる
  await page.click('#btnIntroStart');
  await page.waitForTimeout(400);
}

// 盤面の上端を毎フレーム記録し、動いた回数と、そのとき高さが変わった欄を返す
async function watchBoard(page){
  await page.evaluate(() => {
    const ids = ['.hud', '.controls', '#turn-banner', '#sp-row', '#items-left'];
    const board = document.getElementById('board');
    const snap = () => ({ top: Math.round(board.getBoundingClientRect().top + document.getElementById('board-screen').scrollTop),
      h: ids.map(s => { const e = document.querySelector(s); return e ? e.offsetHeight : -1; }) });
    window.__watch = { last: snap(), moves: [] };
    const tick = () => {
      const s = snap(), w = window.__watch;
      if (s.top !== w.last.top) w.moves.push({ dy: s.top - w.last.top, changed: ids.filter((_, i) => s.h[i] !== w.last.h[i]) });
      w.last = s; requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

// 人の手番で、駒を選ぶ → 必殺技・攻撃・移動のどれかを指す、を繰り返す。実際に指せた手の数を返す
async function autoPlay(page, plies){
  let played = 0;
  for (let ply = 0; ply < plies; ply++) {
    if (await page.$eval('#result-overlay', e => e.classList.contains('active'))) break;
    const mine = await page.$$('#board .selectable');
    if (!mine.length) { await page.waitForTimeout(400); continue; }
    let moved = false;
    for (const s of mine) {
      await s.click(); await page.waitForTimeout(40);
      const btn = await page.$('#btnSkill:not([disabled])');
      if (btn) { await btn.click(); const t = await page.$$('#board .cell.legal-skill'); if (t.length) { await t[0].click(); moved = true; break; } }
      const atk = await page.$$('#board .cell.legal-attack'); if (atk.length) { await atk[0].click(); moved = true; break; }
    }
    if (!moved) for (const s of mine) {
      await s.click(); await page.waitForTimeout(40);
      const mv = await page.$$('#board .cell.legal-move'); if (mv.length) { await mv[ply % mv.length].click(); moved = true; break; }
    }
    if (moved) played++;
    await page.waitForTimeout(700);
  }
  return played;
}

for (const [w, h] of PHONES) {
  test(`[${w}x${h}] プレイ中に盤面が上下に動かない`, { skip, timeout: 240000 }, async () => {
    await withPage(w, h, async page => {
      await startGame(page);
      await watchBoard(page);
      const played = await autoPlay(page, 12);
      assert.ok(played >= 6, '自動対局で手が進まなかった（指せた手: ' + played + '）');
      const moves = await page.evaluate(() => window.__watch.moves);
      assert.equal(moves.length, 0, '盤面が動いた: ' + JSON.stringify(moves.slice(0, 5)));
    });
  });
}

test('どの画面幅でも、手番の案内・ターン表示・必殺ゲージは高さ一定で、切れたりはみ出したりしない', { skip, timeout: 120000 }, async () => {
  for (const w of [320, 360, 390, 430, 600, 700, 701, 900]) {
    await withPage(w, 800, async page => {
      const r = await page.evaluate(() => {
        const R = window.Rules, C = window.Campaign, AI = window.AI;
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById('board-screen').classList.add('active');
        const out = { banner: new Set(), bannerCut: [], hud: new Set(), hudCut: [], sp: new Set(), spOff: [] };
        // 手番の案内：出しうる文をすべて入れる
        const bn = document.getElementById('turn-banner'); bn.classList.add('side-player');
        const texts = ['CPU陣営の手番：考えています', 'プレイヤー陣営の手番：動かす駒を選んでください', '対局終了：引き分け（ターン上限）'];
        for (const [k, d] of Object.entries(R.PIECE_TYPES)) {
          texts.push('選択中：' + d.label + '（HP' + d.hp + '/' + d.hp + '・ATK' + d.atk + '・' + d.moveText + '）');
          texts.push('選択中：' + d.label + 'は沼にはまっていて、この手番は動けません');
          if (R.SKILLS[k]) texts.push('必殺技「' + R.SKILLS[k].name + '」：★のマスを選んでください（Esc で取り消し）');
        }
        for (const t of texts) { bn.textContent = t; out.banner.add(bn.offsetHeight); if (bn.scrollHeight > bn.clientHeight + 1) out.bannerCut.push(t); }
        // ターン表示：一番長くなる組み合わせ
        const hud = document.querySelector('.hud'), c = document.getElementById('hudCenter');
        document.getElementById('tagCpu').textContent = 'CPU陣営・残り16'; document.getElementById('tagPlayer').textContent = 'プレイヤー陣営・残り16';
        const centers = ['ターン 60 / 60・2人対戦'];
        for (const ch of C.CHAPTERS) for (const lv of Object.values(AI.LEVELS)) centers.push('ターン 60 / 60・' + ch.title + '・' + lv.label);
        for (const f of Object.values(R.FIELDS)) for (const lv of Object.values(AI.LEVELS)) centers.push(f.label + '・ターン 60 / 60・' + lv.label);
        for (const t of centers) { c.textContent = t; out.hud.add(hud.offsetHeight); if (c.scrollWidth > c.clientWidth + 1) out.hudCut.push(t); }
        // 必殺ゲージ：満タンの有無・陣営名の長さを変える
        const pill = (who, full) => '<span class="lbl">' + who + 'の必殺ゲージ</span><span class="pips">' + '<i class="on"></i>'.repeat(full ? 5 : 2) + '<i></i>'.repeat(full ? 0 : 3) + '</span>' + (full ? '<span class="full">満タン！</span>' : '');
        const row = document.getElementById('sp-row'), a = document.getElementById('spCpu'), b = document.getElementById('spPlayer');
        for (const [fa, fb] of [[false, false], [true, false], [true, true]]) for (const [na, nb] of [['CPU', '自軍'], ['2P', '1P'], ['魔王軍', 'プレイヤー']]) {
          a.innerHTML = pill(na, fa); a.classList.toggle('full', fa); b.innerHTML = pill(nb, fb); b.classList.toggle('full', fb);
          out.sp.add(row.offsetHeight);
          const rs = [...row.querySelectorAll('.sp, .sp .full')].map(e => e.getBoundingClientRect());
          if (rs.some(q => q.left < 0 || q.right > innerWidth)) out.spOff.push(na + '/' + nb);
        }
        return { banner: [...out.banner], bannerCut: out.bannerCut, hud: [...out.hud], hudCut: out.hudCut, sp: [...out.sp], spOff: out.spOff };
      });
      assert.equal(r.banner.length, 1, `${w}px: 手番の案内の高さが変わる ${r.banner}`);
      assert.deepEqual(r.bannerCut, [], `${w}px: 手番の案内の文字が切れる`);
      assert.equal(r.hud.length, 1, `${w}px: ターン表示の高さが変わる ${r.hud}`);
      assert.deepEqual(r.hudCut, [], `${w}px: ターン表示が省略される`);
      assert.equal(r.sp.length, 1, `${w}px: 必殺ゲージ欄の高さが変わる ${r.sp}`);
      assert.deepEqual(r.spOff, [], `${w}px: 必殺ゲージが画面外にはみ出す`);
    });
  }
});

test('≡ メニュー：開け閉めで盤面が動かず、外側のタップは閉じるだけ（駒を選ばない）', { skip, timeout: 120000 }, async () => {
  await withPage(390, 844, async page => {
    await startGame(page);
    const top = () => page.evaluate(() => Math.round(document.getElementById('board').getBoundingClientRect().top));
    const open = () => page.evaluate(() => !document.getElementById('game-menu').hidden);
    const t0 = await top();
    await page.click('#btnMenu');
    assert.equal(await open(), true, 'メニューが開かない');
    assert.equal(await top(), t0, 'メニューを開くと盤面が動いた');
    await page.click('#btnSound');
    assert.equal(await open(), true, '効果音を切り替えるとメニューが閉じた');
    await page.click('#btnSound');
    await (await page.$('#board .selectable')).click();
    assert.equal(await open(), false, '外側を押してもメニューが閉じない');
    assert.equal((await page.$$('#board .cell.legal-move')).length, 0, '閉じるためのタップで駒が選ばれた');
    await page.click('#btnMenu');
    await page.keyboard.press('Escape');
    assert.equal(await open(), false, 'Esc でメニューが閉じない');
    assert.equal(await top(), t0, '盤面が動いた');
  });
});

test('ステージ紹介カード：対局の始めに出て、「はじめる」・カードの外・Esc で閉じる。初めての人は遊び方の後に出る', { skip, timeout: 120000 }, async () => {
  await withPage(390, 844, async page => {
    const shown = () => page.evaluate(() => document.getElementById('intro-overlay').classList.contains('active'));
    const tutorial = () => page.evaluate(() => document.getElementById('tutorial-overlay').classList.contains('active'));
    await startGame(page);
    assert.equal(await shown(), false, '「はじめる」で閉じない');
    // 新しい対局：カードの外を押して閉じる
    await page.click('#btnMenu');
    await page.click('#btnNewGame');
    await page.waitForTimeout(500);
    assert.equal(await shown(), true, '新しい対局でカードが出ない');
    assert.match(await page.textContent('#introTitle'), /第1章/);
    const top = await page.evaluate(() => Math.round(document.getElementById('board').getBoundingClientRect().top));
    await page.mouse.click(5, 5);
    await page.waitForTimeout(400);
    assert.equal(await shown(), false, 'カードの外を押しても閉じない');
    assert.equal(await page.evaluate(() => Math.round(document.getElementById('board').getBoundingClientRect().top)), top, 'カードを閉じると盤面が動いた');
    // Esc で閉じる
    await page.click('#btnMenu');
    await page.click('#btnNewGame');
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    assert.equal(await shown(), false, 'Esc で閉じない');
    // 初めての人：遊び方 → 閉じるとカード
    await page.evaluate(() => localStorage.removeItem('mct.tutorialSeen'));
    await page.click('#btnMenu');
    await page.click('#btnNewGame');
    await page.waitForTimeout(500);
    assert.equal(await tutorial(), true, '初めての人に遊び方が出ない');
    assert.equal(await shown(), false, '遊び方とカードが同時に出た');
    await page.click('#btnTutorialSkip');
    await page.waitForTimeout(400);
    assert.equal(await shown(), true, '遊び方を閉じた後にカードが出ない');
    await page.click('#btnIntroStart');
  });
});
