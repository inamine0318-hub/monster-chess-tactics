#!/usr/bin/env node
// Codex 自動監査フック（Claude Code 用）
//
// 流れ: Claude の作業終了(Stop) → 差分があれば Codex が読み取り専用で監査 → 結果を会話へ返す
//       → Claude が許可範囲内で修正 → 再び Stop → Codex が再監査（最大 MAX_REAUDITS 回）
//       → 「問題なし」で完了、上限到達なら社長に報告して停止。
//
// 安全設計:
// - Codex は必ず `--sandbox read-only` で起動（書き込み・Git操作は不可）。
// - このスクリプトは作業ツリー・本物の index・ブランチ・コミットを変更しない。
//   スナップショットは一時 index（GIT_INDEX_FILE）で作る（.git/objects に参照されない中間データは書く）。
//   状態ファイルは .git/codex-audit/ に置く（git status に出ない）。
// - ループ防止: 再監査は1回の作業につき MAX_REAUDITS 回まで。差分がなければ何もしない。
//   失敗した状態は自動再試行しない。
// - 監査サイクル中は PreToolUse ガードで git commit / push / 変更破棄系コマンドを拒否する。
//
// 使い方（settings.json から呼ばれる）:
//   node codex-audit-stop.js                 … Stop フック
//   node codex-audit-stop.js --guard         … PreToolUse(Bash|PowerShell) フック
//   node codex-audit-stop.js --clear         … 監査サイクルを手動で終了扱いにする（ガード解除）
//     ※UserPromptSubmit には登録しない。作業途中に届いたユーザーのメッセージでもガードが外れてしまうため。
//   node codex-audit-stop.js --init-baseline … 現在の状態をベースラインとして記録するだけ（手動）

const { spawnSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CODEX_TIMEOUT_MS = 13 * 60 * 1000; // settings.json の timeout(900秒) より短く
const MAX_DIFF_CHARS = 60000;
const MAX_REAUDITS = 2; // 自動修正→再監査の最大サイクル数
const GUARD_TTL_MS = 20 * 60 * 1000; // 監査サイクル中フラグの有効期限（中断時の取り残し対策）

// 監査サイクル中に禁止する Git 操作（自動コミット・Push・既存変更の破棄）
const FORBIDDEN_GIT = /\bgit\b[^\n|;&]*?\s(commit|push|checkout|restore|reset|stash|clean|rebase|merge|switch|revert|rm|mv|apply|am|cherry-pick)\b/i;

const FIX_POLICY = `【自動修正してよい範囲】
- 実際のコードで確認できた明確なバグ
- 計算処理の明白な誤り
- 既存仕様に反する処理
- 表示崩れや UI の不具合
- 既存仕様を変えない安全な改善
【社長の承認なしに変更禁止（指摘があっても修正せず、報告に回す）】
- ゲームルール / 勝敗条件 / 駒の能力やステータス / ゲームバランス / CPU の戦略方針 / 大規模な設計変更
【Git の制約】自動コミット禁止・自動 Push 禁止・既存の未コミット変更を破棄しない（checkout/restore/reset/stash 等は使わない。修正は Edit で該当箇所だけ）。`;

// Codex の判定（OK を含む）を無条件に受け入れず、Claude 自身が差分を独立に確認するための手順
function claudeReview(last, current) {
  return `【Claude による独立確認（判定に関係なく必須）】
Codex の判定が OK でも無条件に受け入れないこと。次を自分で行うこと:
1. \`git diff ${last} ${current}\` で今回の差分（前回監査時点 → 現在）を読む（読み取り専用）。
2. 変更箇所の前後の実コードを Read / Grep で読み、コメントや既存仕様と照合する。
3. Codex の指摘の妥当性に加え、Codex が見逃した可能性のある問題を差分から独立に探す。重点:
   - 戦闘ダメージ計算（森の軽減 damageTo を含む）
   - 反撃処理（反撃するのは生存した防御側で、防御側の攻撃力を使う）
   - CPU の評価計算（scoreMove）と実際のゲーム処理（resolveMove など）の整合性
   - 勝敗判定
   - 駒の移動・攻撃条件（合法手・地形）
   - 既存仕様（コード内コメント・画面の説明文・凡例）との矛盾
4. 問題を見つけたら、根拠としてファイル名・正確な行番号（Grep で取得）・該当コードを示すこと。
5. 報告では「Codex の判定」と「Claude の確認結果」を分けて書き、両者が食い違う場合はその旨を明記すること。`;
}

function git(args, opts = {}) {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} 失敗: ${(r.stderr || '').trim()}`);
  return r.stdout;
}

// 作業ツリー全体（.gitignore 対象を除く・未追跡ファイル含む）を tree オブジェクトにする。
// 一時 index を使うので、本物の index・作業ツリー・refs は変わらない。
function snapshot(root, stateDir) {
  const tmpIndex = path.join(stateDir, `snapshot-${process.pid}.index`);
  const env = { ...process.env, GIT_INDEX_FILE: tmpIndex };
  try {
    git(['-c', 'core.safecrlf=false', 'add', '-A', '--', '.'], { cwd: root, env });
    return git(['write-tree'], { cwd: root, env }).trim();
  } finally {
    fs.rmSync(tmpIndex, { force: true });
  }
}

// 見える化 1: Windows の通知（右下のバルーン/トースト）。監査の進行を妨げないよう切り離して実行する
function notify(title, body) {
  if (process.platform !== 'win32' || process.env.CODEX_AUDIT_NO_NOTIFY) return;
  try {
    const q = s => String(s).replace(/'/g, "''").slice(0, 240);
    const ps = `Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing;
$n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true;
$n.ShowBalloonTip(10000, '${q(title)}', '${q(body)}', [System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 11; $n.Dispose()`;
    const enc = Buffer.from(ps, 'utf16le').toString('base64');
    spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', enc],
      { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch {}
}

// 見える化 2: プロジェクト直下の監査ログ（新しい順に追記。.gitignore 対象）
function appendLog(root, entry) {
  try {
    const file = path.join(root, 'codex-audit-log.md');
    const head = '# Codex 自動監査ログ（新しい順）\n\n自動生成。Claude Code の作業終了時に Codex（読み取り専用）が監査した結果。\n\n';
    let body = '';
    try { body = fs.readFileSync(file, 'utf8').replace(head, ''); } catch {}
    fs.writeFileSync(file, head + entry + '\n---\n\n' + body);
  } catch {}
}

function readText(file) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; }
}

function loadSession(file, sid) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (s.sessionId === sid) return s;
  } catch {}
  return { sessionId: sid, reaudits: 0, lastReport: '', active: false };
}

// cmd.exe 経由のエラーは Shift_JIS で来ることがあるので、UTF-8 で読めなければ Shift_JIS で読む
function decode(buf) {
  if (!buf || !buf.length) return '';
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { try { return new TextDecoder('shift_jis').decode(buf); } catch { return buf.toString('latin1'); } }
}

function findCodex() {
  if (process.env.CODEX_AUDIT_CODEX_CMD) { // テスト用の上書き
    const p = process.env.CODEX_AUDIT_CODEX_CMD;
    if (!fs.existsSync(p)) throw new Error(`Codex が見つかりません: ${p}`);
    return p;
  }
  const r = spawnSync('where', ['codex.cmd'], { encoding: 'utf8', shell: true });
  const first = (r.stdout || '').split(/\r?\n/).find(Boolean);
  if (r.status !== 0 || !first) throw new Error('codex.cmd が見つかりません（npm i -g @openai/codex でインストールが必要）');
  return first.trim();
}

function buildPrompt({ mode, round, stat, names, diff, truncated, prevReport }) {
  const head = mode === 'reaudit'
    ? `あなたは品質保証本部長です。前回のあなたの監査指摘を受けて、Claude Code（開発部長）が修正しました。これは再監査（${round}/${MAX_REAUDITS} 回目）です。読み取り専用で確認してください。

【再監査で必ず確認すること】
1. 前回の指摘それぞれについて「解消 / 未解消 / 対象外（社長承認が必要なため未修正）」を判定する。
2. 今回の修正で新しい不具合や既存機能への悪影響が出ていないか確認する。
3. 修正が許可範囲を超えていないか（ゲームルール・勝敗条件・駒の能力・バランス・CPU の戦略方針・大規模設計を変えていないか）確認する。

【前回の監査レポート】
${prevReport}
`
    : `あなたは品質保証本部長です。Claude Code（開発部長）が直前に行った変更を、読み取り専用で監査してください。
`;
  return `${head}
【厳守】
- ファイルの作成・変更・削除を一切しないこと。修正は行わず、修正案の報告だけにすること。
- git の書き込み系操作（add / commit / push / checkout / reset / stash など）を一切しないこと。

【監査対象】下記の差分（前回の監査時点 → 現在）。差分を中心に、関連する既存コードも必要に応じて読むこと。
※この差分は git diff（HEAD との比較）とは一致しないのが正常です。HEAD との差分のうち、ここに無い部分は監査済みなので、食い違いを指摘する必要はありません。
変更ファイル:
${names}
変更量:
${stat}
${truncated ? '※差分が長いため途中で切り詰めています。必要なら実ファイルを直接読んで確認すること。\n' : ''}
【監査項目】
1. バグ（実行時エラー、状態の不整合、エッジケース）
2. CPU の思考（評価関数・手の選択・不正手や行動不能時の扱い）
3. 戦闘処理（ダメージ計算・反撃・移動・勝敗判定）
4. 駒のバランス（特に王・クイーン）
5. ゲーム全体・既存機能への悪影響
6. UI・保守性（変更箇所に関係するもの）

【行番号の扱い（厳守）】
- 行番号は推測せず、現在の実ファイルからコマンドで取得すること。この環境は Windows（PowerShell）なので grep / nl / sed は使えない。
  例: \`Select-String -Path index.html -Pattern 'attacker.hp -=' | ForEach-Object { "$($_.LineNumber): $($_.Line)" }\`
  例: \`rg -n 'attacker.hp -=' index.html\`
- 差分の @@ ヘッダの「+開始行」は変更後ファイルの正しい行番号なので、照合に使ってよい。
- 行番号を確認できない場合は「行番号未確認」と明記すること。

【出力形式】日本語・簡潔に。指摘ごとに:
- 重要度（高/中/低）
- 区分（自動修正可 / 社長承認が必要）… 下の基準で判定すること
- 該当箇所（ファイル名:開始行-終了行）
- 実際のコードの短い抜粋
- 根拠（なぜ問題か・起きるシナリオ）
- 修正案（提案のみ）
区分の基準: ゲームルール・勝敗条件・駒の能力やステータス・ゲームバランス・CPU の戦略方針・大規模な設計変更に関わるものは「社長承認が必要」。明確なバグ・計算の明白な誤り・既存仕様に反する処理・表示崩れ・仕様を変えない安全な改善は「自動修正可」。
問題がなければ「重大な問題なし」と明記し、確認した観点を列挙すること。最後に総評を1〜3行で。

最終行は必ず次のどちらか1つだけを書くこと（判定用。他の文字を付けない）:
判定: OK      … 自動修正すべき指摘が残っていない（社長承認が必要な指摘のみ、または指摘なし）
判定: 要修正  … 自動修正可の指摘が1件以上ある

【差分】
\`\`\`diff
${diff}
\`\`\`
`;
}

function verdictOf(report) {
  const m = report.match(/判定[:：]\s*(OK|要修正)\s*$/m);
  return m ? m[1] : 'unknown';
}

// 「社長承認が必要」な指摘の件数（判定が OK でも見出しで気付けるようにするため）。
// 再監査で前回の指摘を振り返った行（「前回」を含む行）は数えない。
function approvalCount(report) {
  return report.split(/\r?\n/)
    .filter(l => /区分[^\n]{0,4}?社長承認が必要/.test(l) && !/前回/.test(l))
    .length;
}

function verdictLabel(verdict, report) {
  const base = verdict === 'unknown' ? '不明' : verdict;
  const n = approvalCount(report);
  return n > 0 ? `${base}（要承認 ${n} 件）` : base;
}

function emit(obj) {
  if (obj) process.stdout.write(JSON.stringify(obj));
  process.exit(0);
}

function readHookInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return {}; }
}

function paths(cwd) {
  const root = git(['rev-parse', '--show-toplevel'], { cwd }).trim();
  const gitDir = path.resolve(root, git(['rev-parse', '--git-dir'], { cwd: root }).trim());
  const stateDir = path.join(gitDir, 'codex-audit');
  fs.mkdirSync(stateDir, { recursive: true });
  return {
    root, stateDir,
    lastFile: path.join(stateDir, 'last-tree'),
    failedFile: path.join(stateDir, 'last-failed-tree'),
    lockFile: path.join(stateDir, 'lock'),
    sessionFile: path.join(stateDir, 'session.json'),
    pendingFile: path.join(stateDir, 'pending-result.json'), // 会話に届いたと確認できるまで残す監査結果
    outFile: path.join(stateDir, 'last-message.txt'),
    reportFile: path.join(stateDir, 'last-report.md'),
  };
}

// PreToolUse: 監査サイクル中の自動コミット・Push・変更破棄を拒否する
function guard(input) {
  const cmd = (input.tool_input && input.tool_input.command) || '';
  if (!FORBIDDEN_GIT.test(cmd)) emit(null);
  const p = paths(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const st = loadSession(p.sessionFile, input.session_id || 'unknown');
  if (!st.active) emit(null);
  // サイクルは最後の Stop で active=false に戻る。中断などで残った古いフラグは失効させる
  try {
    if (Date.now() - fs.statSync(p.sessionFile).mtimeMs > GUARD_TTL_MS) emit(null);
  } catch { emit(null); }
  emit({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: '[Codex自動監査] 監査・自動修正サイクル中は git のコミット・Push・変更の破棄を禁止しています（自動コミット/Push禁止・既存変更の保護）。必要ならサイクル終了後にユーザーの指示を受けてから行ってください。',
    },
  });
}

// UserPromptSubmit: ユーザーが新しく指示したら監査サイクルを終了扱いにする
function clear(input) {
  const p = paths(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const st = loadSession(p.sessionFile, input.session_id || 'unknown');
  if (st.active) { st.active = false; fs.writeFileSync(p.sessionFile, JSON.stringify(st)); }
  emit(null);
}

function stop(input) {
  const p = paths(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const sid = input.session_id || 'unknown';
  const st = loadSession(p.sessionFile, sid);
  const save = () => fs.writeFileSync(p.sessionFile, JSON.stringify(st));
  const continuing = !!input.stop_hook_active; // 監査結果を受けて Claude が返答した後の停止か

  // 未配達の監査結果の扱い。
  // 監査中にユーザーが新しいメッセージを送ると、Claude Code はフックの結果を待たずに次へ進み、
  // 結果が会話に届かないことがある。continuing（=結果を受けて返答した後）なら配達済みとして消し、
  // そうでなければ（=届かなかった）同じ結果をもう一度会話へ返す。
  if (continuing) {
    fs.rmSync(p.pendingFile, { force: true });
  } else {
    let pending = null;
    try { pending = JSON.parse(fs.readFileSync(p.pendingFile, 'utf8')); } catch {}
    if (pending && pending.reason) {
      emit({
        decision: 'block',
        reason: `[Codex自動監査] 前回の作業終了時の監査結果が会話に届いていなかったため、再送します（監査は ${pending.at} に完了済み）。\n\n${pending.reason}`,
      });
    }
  }

  const current = snapshot(p.root, p.stateDir);
  const last = readText(p.lastFile);
  if (!last) {
    fs.writeFileSync(p.lastFile, current + '\n');
    emit({ systemMessage: '[Codex自動監査] ベースラインを記録しました。次回以降の変更から監査します。' });
  }

  if (!continuing) { st.reaudits = 0; st.lastReport = ''; st.active = false; }

  if (current === last) {                     // 差分なし → スキップ（サイクル中なら完了）
    if (st.active) { st.active = false; save(); }
    emit(null);
  }

  let mode = 'initial';
  if (continuing) {
    if (!st.lastReport) emit(null);           // 失敗報告後など、再監査の対象外
    if (st.reaudits >= MAX_REAUDITS) {        // 上限後の変更は監査しない（ループ防止）。通知は1回だけ
      st.active = false; st.lastReport = ''; save();
      emit({ systemMessage: `[Codex自動監査] 再監査の上限（${MAX_REAUDITS}回）到達後に変更がありました。この変更は未監査です。次の作業終了時、または /codex-audit で確認してください。` });
    }
    mode = 'reaudit';
  } else if (current === readText(p.failedFile)) {
    emit(null);                               // 同じ状態で失敗済み → 再試行しない
  }

  // 多重起動防止（排他作成。10分以上古いロックは回収）
  try {
    fs.writeFileSync(p.lockFile, String(process.pid), { flag: 'wx' });
  } catch {
    let stale = false;
    try { stale = Date.now() - fs.statSync(p.lockFile).mtimeMs > 10 * 60 * 1000; } catch {}
    // ロックを持つプロセスが既に終了していれば即座に回収する
    try { process.kill(Number(readText(p.lockFile)), 0); } catch { stale = true; }
    if (!stale) emit(null);
    fs.rmSync(p.lockFile, { force: true });
    try { fs.writeFileSync(p.lockFile, String(process.pid), { flag: 'wx' }); } catch { emit(null); }
  }

  let result;
  try {
    const names = git(['diff', '--name-status', last, current], { cwd: p.root }).trim();
    const stat = git(['diff', '--stat', last, current], { cwd: p.root }).trim();
    let diff = git(['diff', last, current], { cwd: p.root });
    const truncated = diff.length > MAX_DIFF_CHARS;
    if (truncated) diff = diff.slice(0, MAX_DIFF_CHARS);
    const round = mode === 'reaudit' ? st.reaudits + 1 : 0;

    const codex = findCodex();
    fs.rmSync(p.outFile, { force: true });
    const fileCount = names ? names.split('\n').length : 0;
    notify('Codex部長：監査を開始しました', `${mode === 'reaudit' ? `再監査 ${round}/${MAX_REAUDITS}` : '監査'}・変更ファイル ${fileCount} 件（読み取り専用）`);
    const r = spawnSync(`"${codex}"`, [
      // 見える化 3: --ephemeral を付けず、監査セッションを Codex 側の履歴（~/.codex/sessions）にも残す
      'exec', '--sandbox', 'read-only', '--color', 'never',
      '-C', `"${p.root}"`, '-o', `"${p.outFile}"`, '-',
    ], {
      cwd: p.root, shell: true, timeout: CODEX_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024,
      input: buildPrompt({ mode, round, stat, names, diff, truncated, prevReport: st.lastReport }),
    });

    const report = readText(p.outFile);
    if (r.error || r.status !== 0 || !report) {
      const why = r.error ? (r.error.code === 'ETIMEDOUT' ? 'タイムアウト' : r.error.message)
        : r.status !== 0 ? `終了コード ${r.status}` : '監査結果が空';
      const tail = (decode(r.stderr) + decode(r.stdout)).trim().split(/\r?\n/).slice(-15).join('\n');
      throw new Error(`${why}\n${tail}`);
    }

    // 監査中にコードが変更されていないか確認（Codex は read-only なので通常は起きない）
    const after = snapshot(p.root, p.stateDir);
    const tampered = after !== current;

    fs.writeFileSync(p.lastFile, current + '\n');
    fs.rmSync(p.failedFile, { force: true });
    fs.writeFileSync(p.reportFile, report);
    if (mode === 'reaudit') st.reaudits += 1;
    st.lastReport = report;
    st.active = true;
    save();

    const verdict = verdictOf(report);
    const left = MAX_REAUDITS - st.reaudits;
    let instruction;
    if (tampered) {
      instruction = '⚠️ 監査の前後で作業ツリーが変化しました（Codex または他のプロセスが変更した可能性）。修正は行わず、git status の確認を社長に依頼して停止すること。自動で戻さないこと。';
    } else if (verdict === 'OK') {
      instruction = `Codex の判定は OK。ただし下記の独立確認を必ず行うこと。
- 独立確認で問題が見つからなければ、結果（社長承認が必要な指摘があればその一覧）を報告して作業を終えること。
- 自動修正可の範囲の問題が見つかった場合は、根拠を示したうえで Edit により最小限に修正して作業を終えること（作業終了時に Codex が自動で再監査します。残り ${left} 回${left === 0 ? '：上限のため修正せず報告のみ' : ''}）。
- 社長承認が必要な問題は修正せず報告すること。
${claudeReview(last, current)}
${FIX_POLICY}`;
    } else if (left > 0 || mode === 'initial') {
      instruction = `判定は「${verdict === '要修正' ? '要修正' : '判定不明（レポートを読んで判断）'}」。
1. 「自動修正可」の指摘を Read/Grep で実コードと照合し、実在するものだけ、下記の許可範囲内で Edit により最小限に修正すること。
2. 「社長承認が必要」な指摘や許可範囲外のものは修正せず、報告にまとめること。
3. 下記の独立確認で Codex が見逃した問題が見つかった場合も、許可範囲内なら同様に修正してよい。
4. 修正したら作業を終えること。作業終了時に Codex が自動で再監査します（残り ${left} 回）。修正しなかった場合は報告して終えること。
${claudeReview(last, current)}
${FIX_POLICY}`;
    } else {
      instruction = `再監査の上限（${MAX_REAUDITS} 回）に達しましたが、${verdict === '要修正' ? '自動修正可の指摘が残っています' : 'Codex の判定を読み取れませんでした（判定不明）'}。これ以上修正しないこと。下記の独立確認は行ったうえで、未解決の指摘・試した修正・社長の判断が必要な点を社長（ユーザー）に報告して停止すること。
${claudeReview(last, current)}`;
    }

    const title = mode === 'reaudit' ? `再監査 ${st.reaudits}/${MAX_REAUDITS}` : '監査';
    const stamp = new Date().toLocaleString('ja-JP');
    const label = verdictLabel(verdict, report);
    notify(`Codex部長：${title}完了`, `判定 ${label}${tampered ? '（⚠ 監査中に作業ツリーが変化）' : ''}・結果は Claude Code の会話と codex-audit-log.md に表示`);
    appendLog(p.root, `## ${stamp}　${title}　判定: ${label}\n\n変更（${last.slice(0, 7)} → ${current.slice(0, 7)}）:\n\n\`\`\`\n${names}\n\`\`\`\n\n${report}\n`);
    result = {
      decision: 'block',
      reason:
`[Codex自動監査 ${title} 結果] 変更（${last.slice(0, 7)} → ${current.slice(0, 7)}）を Codex が読み取り専用で監査しました。

変更ファイル:
${names}

----- Codex 監査レポート -----
${report}
----- ここまで -----

Claude への指示: このレポートをユーザーに提示すること。${instruction}`,
    };
  } catch (e) {
    if (mode === 'initial') fs.writeFileSync(p.failedFile, current + '\n');
    notify('Codex部長：監査に失敗しました', String(e.message).split('\n')[0]);
    appendLog(p.root, `## ${new Date().toLocaleString('ja-JP')}　監査失敗\n\n理由: ${e.message}\n`);
    st.lastReport = '';
    st.active = false;
    save();
    result = {
      decision: 'block',
      reason:
`[Codex自動監査 失敗] 監査は成功していません（成功扱いにしない）。
理由: ${e.message}

Claude への指示: 監査が失敗したことと理由をユーザーにそのまま伝えて停止すること。コードの修正は行わないこと。同じ状態では自動再試行しません（次の変更時に再実行されます。手動なら /codex-audit）。`,
    };
  } finally {
    fs.rmSync(p.lockFile, { force: true });
  }
  // 会話に届いたと確認できるまで（次の continuing の Stop まで）保存しておく
  try {
    fs.writeFileSync(p.pendingFile, JSON.stringify({ at: new Date().toLocaleString('ja-JP'), reason: result.reason }));
  } catch {}
  emit(result); // process.exit は finally を飛ばすので、ロック解除の後で出力する
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--init-baseline')) {
    const p = paths(process.env.CLAUDE_PROJECT_DIR || process.cwd());
    const t = snapshot(p.root, p.stateDir);
    fs.writeFileSync(p.lastFile, t + '\n');
    fs.rmSync(p.failedFile, { force: true });
    console.log(`ベースラインを記録しました: ${t}`);
    return;
  }
  const input = readHookInput();
  if (args.includes('--guard')) return guard(input);
  if (args.includes('--clear')) return clear(input);
  return stop(input);
}

try {
  main();
} catch (e) {
  // スクリプト自体の異常（Git リポジトリ外など）も成功扱いにせず表示する
  if (process.argv.includes('--guard') || process.argv.includes('--clear')) process.exit(0);
  process.stdout.write(JSON.stringify({ systemMessage: `[Codex自動監査] 実行できませんでした: ${e.message}` }));
  process.exit(0);
}
