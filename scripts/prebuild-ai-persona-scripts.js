#!/usr/bin/env node

const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { DatabaseSync } = require("node:sqlite");
const { execFile } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const DB_PATH = process.env.DB_PATH || path.join(ROOT, "lunchthon.db");
const SOURCE_CODEX_HOME = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
const PREBUILD_CODEX_HOME_ROOT = process.env.PREBUILD_CODEX_HOME_ROOT || path.join(os.tmpdir(), "lunchthon-codex-homes");
const CODEX_BIN = process.env.CODEX_BIN || "codex";
const CODEX_MODEL = process.env.PREBUILD_CODEX_MODEL || "gpt-5.4-mini";
const FULL_SETS_PER_PAIR = Number(process.env.PREBUILD_FULL_SETS_PER_PAIR || 20);
const CODEX_TIMEOUT_MS = Number(process.env.PREBUILD_CODEX_TIMEOUT_MS || 180000);
const CODEX_RETRIES = Number(process.env.PREBUILD_CODEX_RETRIES || 3);
const GENERATION_RETRIES = Number(process.env.PREBUILD_GENERATION_RETRIES || 0);

const args = parseArgs(process.argv.slice(2));
const personas = loadPersonas();
const questions = loadQuestions();
const db = initDatabase();

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});

async function main() {
  if (args.stats) {
    printStats();
    return;
  }

  const limit = Number(args.limit || 1);
  const targetSetCount = clampTargetSetCount(Number(args.targetSets || process.env.PREBUILD_TARGET_SETS || 5));
  const topicFilter = args.topic ? new Set([args.topic]) : null;
  const personaFilter = args.persona ? new Set([args.persona]) : null;
  const jobs = [];

  for (const topic of questions) {
    if (topicFilter && !topicFilter.has(topic)) continue;
    for (const persona of personas) {
      if (personaFilter && !personaFilter.has(persona.title)) continue;
      const missing = getMissingSetIndexes(topic, persona.title, targetSetCount);
      if (missing.length === 0 && !args.force) continue;
      jobs.push({
        topic,
        persona,
        missing: args.force ? range(targetSetCount) : missing,
      });
    }
  }

  if (jobs.length === 0) {
    console.log("생성할 빈 데이터가 없습니다.");
    printStats();
    return;
  }

  const selected = jobs.slice(0, Math.max(1, limit));
  const concurrency = Math.max(1, Number(args.concurrency || process.env.PREBUILD_CONCURRENCY || 1));
  console.log(`생성 대상: ${selected.length}개 persona/topic pair`);
  console.log(`목표 세트 수: ${targetSetCount}개`);
  console.log(`동시 생성: ${concurrency}개`);

  await runJobPool(selected, concurrency);

  printStats();
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--stats") parsed.stats = true;
    else if (token === "--force") parsed.force = true;
    else if (token === "--limit") parsed.limit = argv[++index];
    else if (token === "--concurrency") parsed.concurrency = argv[++index];
    else if (token === "--target-sets") parsed.targetSets = argv[++index];
    else if (token === "--topic") parsed.topic = argv[++index];
    else if (token === "--persona") parsed.persona = argv[++index];
  }
  return parsed;
}

function clampTargetSetCount(value) {
  if (!Number.isFinite(value) || value < 1) return 5;
  return Math.max(1, Math.min(FULL_SETS_PER_PAIR, Math.floor(value)));
}

async function runJobPool(jobs, concurrency) {
  let nextIndex = 0;
  const failures = [];

  async function worker(workerIndex) {
    while (nextIndex < jobs.length) {
      const index = nextIndex;
      nextIndex += 1;
      const job = jobs[index];
      const label = `[${index + 1}/${jobs.length}] ${job.persona.title} / ${job.topic}`;
      console.log(`${label} (worker ${workerIndex + 1})`);

      try {
        const sets = await generateUniqueSets(job.topic, job.persona, job.missing);
        saveSetsWithConflictRetry(job.topic, job.persona, job.missing, sets);
        console.log(`  저장 완료: ${sets.length}세트`);
      } catch (error) {
        failures.push({ label, error });
        console.error(`  실패: ${firstLine(error.message)}`);
      }
    }
  }

  await Promise.all(range(Math.min(concurrency, jobs.length)).map((index) => worker(index)));

  if (failures.length > 0) {
    throw new Error(`${failures.length}개 pair 생성 실패: ${failures.map((failure) => failure.label).join(" / ")}`);
  }
}

function initDatabase() {
  const database = new DatabaseSync(DB_PATH);
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS ai_persona_script_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic TEXT NOT NULL,
      persona_title TEXT NOT NULL,
      set_index INTEGER NOT NULL,
      lines_json TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'codex-prebuild',
      use_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(topic, persona_title, set_index)
    );
    CREATE INDEX IF NOT EXISTS idx_ai_persona_script_sets_lookup
      ON ai_persona_script_sets(topic, persona_title);
    CREATE TABLE IF NOT EXISTS ai_persona_script_line_texts (
      text TEXT PRIMARY KEY,
      script_set_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(script_set_id) REFERENCES ai_persona_script_sets(id) ON DELETE CASCADE
    );
  `);
  backfillLineTextIndex(database);
  return database;
}

function backfillLineTextIndex(database) {
  database.exec(`
    INSERT OR IGNORE INTO ai_persona_script_line_texts (text, script_set_id)
    SELECT json_extract(value, '$.text') AS text, ai_persona_script_sets.id
    FROM ai_persona_script_sets, json_each(lines_json)
    WHERE json_extract(value, '$.text') IS NOT NULL
      AND json_extract(value, '$.text') != ''
  `);
}

function loadPersonas() {
  const source = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
  const match = source.match(/const PERSONAS = (\[[\s\S]*?\n\];)/);
  if (!match) throw new Error("server.js에서 PERSONAS 배열을 찾지 못했습니다.");
  return vm.runInNewContext(match[1].replace(/;$/, ""), {});
}

function loadQuestions() {
  const source = fs.readFileSync(path.join(ROOT, "questions.js"), "utf8");
  const match = source.match(/\[[\s\S]*\]/);
  if (!match) throw new Error("questions.js에서 질문 배열을 찾지 못했습니다.");
  return JSON.parse(match[0]);
}

function getMissingSetIndexes(topic, personaTitle, targetSetCount) {
  const rows = db.prepare(`
    SELECT set_index
    FROM ai_persona_script_sets
    WHERE topic = ? AND persona_title = ?
  `).all(topic, personaTitle);
  const existing = new Set(rows.map((row) => row.set_index));
  return range(targetSetCount).filter((index) => !existing.has(index));
}

async function generateSets(topic, persona, setIndexes, avoidLines = []) {
  const output = await runCodex(buildPrompt(topic, persona, setIndexes, avoidLines));
  const parsed = parseJsonObject(output);
  const rawSets = Array.isArray(parsed) ? parsed : parsed.sets;
  const normalized = normalizeSets(rawSets, setIndexes);

  if (normalized.length !== setIndexes.length) {
    throw new Error(`요청 ${setIndexes.length}세트 중 ${normalized.length}세트만 유효합니다.`);
  }

  return normalized;
}

async function generateUniqueSets(topic, persona, setIndexes, initialAvoidLines = []) {
  let duplicateTexts = initialAvoidLines;
  for (let attempt = 1; attempt <= GENERATION_RETRIES + 1; attempt += 1) {
    const sets = await generateSets(topic, persona, setIndexes, duplicateTexts);
    duplicateTexts = [...new Set([...initialAvoidLines, ...findDuplicateTexts(sets)])];
    const remainingDuplicates = findDuplicateTexts(sets);
    if (remainingDuplicates.length === 0) return sets;
    if (attempt > GENERATION_RETRIES) {
      throw new Error(`중복 문장 ${remainingDuplicates.length}개가 남아 저장을 중단합니다: ${remainingDuplicates.slice(0, 3).join(" / ")}`);
    }
    console.warn(`  중복 문장 ${remainingDuplicates.length}개 감지, 같은 pair 재생성 ${attempt}/${GENERATION_RETRIES}`);
  }

  throw new Error("고유 대화 세트 생성에 실패했습니다.");
}

function buildPrompt(topic, persona, setIndexes, avoidLines = []) {
  const setList = setIndexes.join(", ");
  const examples = Array.isArray(persona.patterns) ? persona.patterns.join(", ") : "";

  return [
    "너는 해커톤 게임 '진짜 사람 찾기 밸런스게임'의 사전 데이터셋을 만드는 작가다.",
    "최종 응답은 JSON 객체만 출력하라. 설명, 마크다운, 코드블록, 접두사는 금지.",
    "",
    "목표:",
    "- 한 AI 페르소나가 아래 밸런스게임 주제에 대해 2분 동안 자연스럽게 끼어드는 대화 세트를 만든다.",
    "- 각 세트는 같은 페르소나지만 생각의 결, 단어 선택, 타이밍이 서로 달라야 한다.",
    "- 실제 채팅에 그대로 노출되므로 복붙 느낌, 상담가 말투, 전문가 말투, 유튜버 진행 말투를 피한다.",
    "",
    "작성 규칙:",
    "- 한국어, 친구들끼리 하는 밸런스게임 말투.",
    "- 각 세트는 5~7개 발언.",
    "- 각 발언은 15~75자. 너무 완성된 문장만 쓰지 말고 망설임, 웃음, 짧은 반박을 섞는다.",
    "- at은 라운드 시작 후 밀리초이며 1500~116000 사이. 한 세트 안에서 오름차순.",
    "- 이름, speaker, AI 언급, 해설은 넣지 않는다. text만 실제 말처럼 쓴다.",
    "- 세트끼리 같은 문장이나 거의 같은 문장 금지.",
    "- '존중', '신뢰', '경계선', '커뮤니케이션' 같은 상담식 단어를 반복하지 않는다.",
    "",
    `밸런스 주제: ${topic}`,
    `페르소나: ${persona.title}`,
    `페르소나 힌트: ${persona.tell}`,
    `자주 쓰는 결: ${examples}`,
    `만들 setIndex: ${setList}`,
    avoidLines.length
      ? [
          "",
          "이번 재생성에서 절대 그대로 쓰면 안 되는 중복 문장:",
          ...avoidLines.slice(0, 30).map((line) => `- ${line}`),
        ].join("\n")
      : "",
    "",
    "출력 형식:",
    JSON.stringify({
      sets: [
        {
          setIndex: setIndexes[0] ?? 0,
          lines: [
            { at: 2400, text: "예시처럼 실제 채팅 한 줄만 쓴다" },
            { at: 18500, text: "두 번째 발언도 같은 사람 말투로 이어진다" },
          ],
        },
      ],
    }),
  ].join("\n");
}

async function runCodex(prompt) {
  let lastError = null;
  for (let attempt = 1; attempt <= CODEX_RETRIES + 1; attempt += 1) {
    try {
      return await runCodexOnce(prompt);
    } catch (error) {
      lastError = error;
      if (attempt > CODEX_RETRIES || !isRetryableCodexError(error)) break;
      const delay = Math.min(45000, 6000 * attempt);
      console.warn(`  Codex 일시 오류, ${Math.round(delay / 1000)}초 후 재시도 ${attempt}/${CODEX_RETRIES}: ${firstLine(error.message)}`);
      await sleep(delay);
    }
  }

  throw lastError;
}

function runCodexOnce(prompt) {
  return new Promise((resolve, reject) => {
    const isolatedCodexHome = createIsolatedCodexHome();
    const child = execFile(
      CODEX_BIN,
      [
        "exec",
        "--model",
        CODEX_MODEL,
        "--ignore-user-config",
        "--sandbox",
        "read-only",
        "--color",
        "never",
        "-C",
        ROOT,
        "-",
      ],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          CODEX_HOME: isolatedCodexHome,
        },
        timeout: CODEX_TIMEOUT_MS,
        maxBuffer: 1024 * 1024 * 16,
      },
      (error, stdout, stderr) => {
        cleanupIsolatedCodexHome(isolatedCodexHome);
        if (error) {
          reject(new Error(stderr || error.message));
          return;
        }
        resolve(stdout);
      },
    );

    child.stdin.end(prompt);
  });
}

function createIsolatedCodexHome() {
  fs.mkdirSync(PREBUILD_CODEX_HOME_ROOT, { recursive: true });
  const isolatedHome = fs.mkdtempSync(path.join(PREBUILD_CODEX_HOME_ROOT, "worker-"));
  for (const fileName of ["auth.json", "version.json", "installation_id"]) {
    const source = path.join(SOURCE_CODEX_HOME, fileName);
    const target = path.join(isolatedHome, fileName);
    if (fs.existsSync(source)) {
      fs.copyFileSync(source, target);
    }
  }
  return isolatedHome;
}

function cleanupIsolatedCodexHome(isolatedHome) {
  try {
    fs.rmSync(isolatedHome, { recursive: true, force: true });
  } catch {
    // Ignore temp cleanup failures.
  }
}

function isRetryableCodexError(error) {
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("capacity") ||
    message.includes("timed out") ||
    message.includes("timeout") ||
    message.includes("rate limit") ||
    message.includes("temporarily") ||
    message.includes("connection") ||
    message.includes("econnreset")
  );
}

function firstLine(text) {
  return String(text || "").split(/\r?\n/).find(Boolean) || "unknown error";
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonObject(output) {
  const cleaned = String(output || "")
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [
    cleaned,
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
    cleaned.slice(cleaned.indexOf("["), cleaned.lastIndexOf("]") + 1),
  ].filter((candidate) => candidate && candidate.length > 1);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next JSON-looking range.
    }
  }

  throw new Error("Codex 응답에서 JSON을 파싱하지 못했습니다.");
}

function normalizeSets(rawSets, requestedIndexes) {
  if (!Array.isArray(rawSets)) return [];
  const requested = new Set(requestedIndexes);
  const byIndex = new Map();

  for (const raw of rawSets) {
    const setIndex = Number(raw?.setIndex);
    if (!requested.has(setIndex) || byIndex.has(setIndex)) continue;
    const lines = normalizeLines(raw?.lines);
    if (lines.length < 5) continue;
    byIndex.set(setIndex, { setIndex, lines });
  }

  return requestedIndexes
    .filter((index) => byIndex.has(index))
    .map((index) => byIndex.get(index));
}

function normalizeLines(rawLines) {
  if (!Array.isArray(rawLines)) return [];
  const seen = new Set();
  return rawLines
    .map((line) => ({
      at: Math.max(1500, Math.min(116000, Number(line?.at || line?.time || 0))),
      text: normalizeText(line?.text || ""),
    }))
    .filter((line) => {
      if (!line.text || seen.has(line.text)) return false;
      seen.add(line.text);
      return true;
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, 7);
}

function normalizeText(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/^(대사|발언|text)\s*[:：]\s*/i, "")
    .slice(0, 90)
    .trim();
}

function findDuplicateTexts(sets) {
  const duplicates = new Set();
  const seen = new Set();
  const exists = db.prepare("SELECT 1 FROM ai_persona_script_line_texts WHERE text = ? LIMIT 1");

  for (const set of sets) {
    for (const line of set.lines) {
      if (seen.has(line.text) || exists.get(line.text)) {
        duplicates.add(line.text);
      }
      seen.add(line.text);
    }
  }

  return [...duplicates];
}

function findDuplicateTextsWithinSets(sets) {
  const duplicates = new Set();
  const seen = new Set();
  for (const set of sets) {
    for (const line of set.lines) {
      if (seen.has(line.text)) duplicates.add(line.text);
      seen.add(line.text);
    }
  }
  return [...duplicates];
}

function isLineTextConflict(error) {
  const message = String(error?.message || "");
  return message.includes("UNIQUE constraint failed: ai_persona_script_line_texts.text");
}

async function saveSetsWithConflictRetry(topic, persona, setIndexes, initialSets) {
  let sets = initialSets;
  let avoidLines = [];

  for (let attempt = 1; attempt <= GENERATION_RETRIES + 1; attempt += 1) {
    try {
      saveSets(topic, persona.title, sets);
      return;
    } catch (error) {
      if (attempt > GENERATION_RETRIES || !isLineTextConflict(error)) throw error;
      avoidLines = [...new Set([...avoidLines, ...sets.flatMap((set) => set.lines.map((line) => line.text))])];
      console.warn(`  저장 중 중복 충돌, 같은 pair 재생성 ${attempt}/${GENERATION_RETRIES}`);
      sets = await generateUniqueSets(topic, persona, setIndexes, avoidLines);
    }
  }
}

function saveSets(topic, personaTitle, sets) {
  const insert = db.prepare(`
    INSERT INTO ai_persona_script_sets (topic, persona_title, set_index, lines_json, source)
    VALUES (?, ?, ?, ?, 'codex-prebuild')
    ON CONFLICT(topic, persona_title, set_index)
    DO UPDATE SET
      lines_json = excluded.lines_json,
      source = excluded.source,
      updated_at = CURRENT_TIMESTAMP
  `);
  const selectSetId = db.prepare(`
    SELECT id
    FROM ai_persona_script_sets
    WHERE topic = ? AND persona_title = ? AND set_index = ?
  `);
  const deleteLineTexts = db.prepare("DELETE FROM ai_persona_script_line_texts WHERE script_set_id = ?");
  const insertLineText = db.prepare(`
    INSERT INTO ai_persona_script_line_texts (text, script_set_id)
    VALUES (?, ?)
  `);

  db.exec("BEGIN");
  try {
    sets.forEach((set) => {
      insert.run(topic, personaTitle, set.setIndex, JSON.stringify(set.lines));
      const row = selectSetId.get(topic, personaTitle, set.setIndex);
      if (!row) throw new Error(`저장된 세트 ID를 찾지 못했습니다: ${personaTitle} ${set.setIndex}`);
      deleteLineTexts.run(row.id);
      set.lines.forEach((line) => insertLineText.run(line.text, row.id));
    });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function printStats() {
  const count = db.prepare("SELECT COUNT(*) AS count FROM ai_persona_script_sets").get().count;
  const baselinePairs = db.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT topic, persona_title
      FROM ai_persona_script_sets
      GROUP BY topic, persona_title
      HAVING COUNT(DISTINCT set_index) >= ?
    )
  `).get(5).count;
  const fullPairs = db.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT topic, persona_title
      FROM ai_persona_script_sets
      GROUP BY topic, persona_title
      HAVING COUNT(DISTINCT set_index) >= ?
    )
  `).get(FULL_SETS_PER_PAIR).count;
  const playableTopics = db.prepare(`
    SELECT COUNT(*) AS count FROM (
      SELECT topic
      FROM (
        SELECT topic, persona_title
        FROM ai_persona_script_sets
        GROUP BY topic, persona_title
        HAVING COUNT(DISTINCT set_index) >= ?
      )
      GROUP BY topic
      HAVING COUNT(*) >= 6
    )
  `).get(5).count;
  const baselineTarget = personas.length * questions.length * 5;
  const fullTarget = personas.length * questions.length * FULL_SETS_PER_PAIR;
  const targetPairs = personas.length * questions.length;
  const baselinePercent = baselineTarget === 0 ? "0.00" : ((count / baselineTarget) * 100).toFixed(2);
  const fullPercent = fullTarget === 0 ? "0.00" : ((count / fullTarget) * 100).toFixed(2);

  console.log(`페르소나: ${personas.length}`);
  console.log(`주제: ${questions.length}`);
  console.log(`기준 5세트 목표: ${baselineTarget}`);
  console.log(`기준 20세트 목표: ${fullTarget}`);
  console.log(`현재 세트: ${count} (5세트 기준 ${baselinePercent}%, 20세트 기준 ${fullPercent}%)`);
  console.log(`완성 persona/topic pair (5세트): ${baselinePairs}/${targetPairs}`);
  console.log(`완성 persona/topic pair (20세트): ${fullPairs}/${targetPairs}`);
  console.log(`플레이 가능한 사전생성 주제: ${playableTopics}/${questions.length}`);
}

function range(count) {
  return Array.from({ length: count }, (_, index) => index);
}
