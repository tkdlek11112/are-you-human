const http = require("http");
const fs = require("fs");
const crypto = require("crypto");
const os = require("os");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { execFile } = require("child_process");

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "0.0.0.0";
const ROOT = __dirname;
const SESSION = process.env.CODEX_TMUX_SESSION || "ai-infiltrator-codex";
const JOB_DIR = path.join(ROOT, ".codex-tmux-jobs");
const DB_PATH = process.env.DB_PATH || path.join(ROOT, "lunchthon.db");
const CODEX_BIN = process.env.CODEX_BIN || "codex";
const TMUX_BIN = process.env.TMUX_BIN || "tmux";
const GAME_MS = Number(process.env.GAME_SECONDS || 120) * 1000;
const VOTE_MS = Number(process.env.VOTE_SECONDS || 10) * 1000;
const RESULT_MS = Number(process.env.RESULT_SECONDS || 8) * 1000;
const STARTING_MS = Number(process.env.STARTING_SECONDS || 5) * 1000;
const AI_FIRST_LINE_MIN_MS = Number(process.env.AI_FIRST_LINE_MIN_SECONDS || 5) * 1000;
const AI_FIRST_LINE_MAX_MS = Number(process.env.AI_FIRST_LINE_MAX_SECONDS || 15) * 1000;
const AI_GAP_EXTRA_MIN_MS = Number(process.env.AI_GAP_EXTRA_MIN_SECONDS || 5) * 1000;
const AI_GAP_EXTRA_MAX_MS = Number(process.env.AI_GAP_EXTRA_MAX_SECONDS || 10) * 1000;
const MIN_HUMANS = 2;
const ROUND_HUMANS = 2;
const AI_COUNT = 6;
const PREBUILT_READY_SET_COUNT = Number(process.env.PREBUILT_READY_SET_COUNT || 5);
const PREBUILT_FULL_SET_COUNT = Number(process.env.PREBUILT_FULL_SET_COUNT || 20);
let codexQueue = Promise.resolve();
const clients = new Map();
const sessions = new Map();
const kickedSessions = new Set();
const aiTimers = new Set();
let nextTopicIndex = 0;
let room = createRoom();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

const OPENINGS = [
  "자, 바로 가보자. 선택만 하지 말고 이유까지 말해야 재밌습니다.",
  "이건 답 갈릴 것 같은데요? 너무 정답처럼 말하면 더 의심받습니다.",
  "한 명씩 골라봅시다. 허세 금지, 실제로 그 상황이면 어떨지로요.",
];

const SOLO_NAMES = [
  "영수",
  "영호",
  "영식",
  "영철",
  "광수",
  "상철",
  "경수",
  "영숙",
  "정숙",
  "순자",
  "영자",
  "옥순",
  "현숙",
  "정희",
];

const QUESTIONS = loadQuestions();
const db = initDatabase();

const PERSONAS = [
  { title: "단답 회피형", tell: "짧게 말하고 깊게 들어가려 하면 말을 돌립니다.", patterns: ["음 글쎄", "난 별로", "모르겠음"] },
  { title: "장문 과몰입러", tell: "상황을 머릿속으로 길게 상상하고 감정이 먼저 올라옵니다.", patterns: ["상상해봤는데", "그 순간", "하루 종일"] },
  { title: "안정형 중재자", tell: "상대 입장도 보면서 너무 세게 몰아가지 않습니다.", patterns: ["서로", "미리 말하면", "조율"] },
  { title: "불안형 확인러", tell: "괜찮다고 하면서도 확인받고 싶어 하는 티가 납니다.", patterns: ["진짜 괜찮은지", "나만", "계속 신경"] },
  { title: "회피형 쿨러", tell: "감정 얘기를 피하고 독립적인 척합니다.", patterns: ["알아서 해", "상관없어", "근데"] },
  { title: "팩폭러", tell: "돌려 말하지 않고 선 넘는지 아닌지 바로 자릅니다.", patterns: ["그건 선 넘지", "솔직히", "말이 안 됨"] },
  { title: "우유부단러", tell: "양쪽 다 이해된다고 하다가 결론을 자주 바꿉니다.", patterns: ["근데 또", "아닌가", "애매해"] },
  { title: "질투 인정러", tell: "질투가 난다는 걸 숨기지 않습니다.", patterns: ["질투남", "부러운데", "삐질 듯"] },
  { title: "쿨한 척 실패러", tell: "쿨한 척 시작하지만 금방 속마음이 나옵니다.", patterns: ["괜찮지", "근데 막상", "잠 못 잠"] },
  { title: "경험담러", tell: "자기 주변 사례나 예전 일을 끌고 와서 말합니다.", patterns: ["내 친구가", "전에", "봤는데"] },
  { title: "질문폭격러", tell: "바로 답하지 않고 조건을 계속 묻습니다.", patterns: ["누구랑?", "얼마나 친한데?", "왜 굳이?"] },
  { title: "밈드립러", tell: "진지한 순간에도 드립과 밈으로 분위기를 흐립니다.", patterns: ["어림없지", "레전드", "그건 좀"] },
  { title: "눈치형", tell: "본인 의견보다 상대 기분과 분위기를 먼저 살핍니다.", patterns: ["상대가 싫다면", "분위기", "눈치"] },
  { title: "감성파", tell: "논리보다 서운함, 외로움 같은 감정 단어를 많이 씁니다.", patterns: ["서운해", "마음이", "속상"] },
  { title: "논리파", tell: "감정보다 조건과 기준을 따지지만 너무 딱딱하진 않습니다.", patterns: ["조건은", "기준", "같은 상황"] },
  { title: "농담 회피러", tell: "불편한 대목이 나오면 농담으로 빠져나갑니다.", patterns: ["하하", "모른 척", "웃기긴 한데"] },
  { title: "현실주의자", tell: "사람 마음은 생각보다 안 쿨하다고 보는 쪽입니다.", patterns: ["현실적으로", "막상", "쉽지 않음"] },
  { title: "이상주의자", tell: "믿음과 자유를 중요하게 보려 하지만 가끔 흔들립니다.", patterns: ["믿으면", "자유", "그래도"] },
  { title: "선긋기러", tell: "친구여도 연애 중 지켜야 할 선이 있다고 봅니다.", patterns: ["선", "여기까지", "연애 중이면"] },
  { title: "상대입장러", tell: "내가 당하는 쪽보다 상대가 느낄 감정을 먼저 생각합니다.", patterns: ["반대로", "상대 입장", "내가 하면"] },
  { title: "친구편러", tell: "연애보다 오래된 친구 관계도 존중해야 한다고 봅니다.", patterns: ["친구잖아", "오래된", "무조건 막는 건"] },
  { title: "애인편러", tell: "연애 중이면 애인이 불편하지 않게 하는 게 우선이라고 봅니다.", patterns: ["애인이 싫다는데", "우선", "굳이"] },
  { title: "극단선택러", tell: "중간이 없고 선택을 세게 밀어붙입니다.", patterns: ["무조건", "절대", "끝"] },
  { title: "조심형", tell: "세게 말하지 않고 단어를 고르며 조심스럽게 답합니다.", patterns: ["조금", "아마", "나는 좀"] },
  { title: "ㅋㅋ남발러", tell: "민망하거나 불편할수록 웃음 표시를 많이 씁니다.", patterns: ["ㅋㅋ", "아니", "개웃긴데"] },
  { title: "무덤덤러", tell: "감정 기복이 적고 무심하게 말합니다.", patterns: ["별생각 없음", "그럴 수도", "난 괜찮"] },
  { title: "긴장형", tell: "작은 상황도 크게 걱정하고 불안해합니다.", patterns: ["불안", "계속", "신경"] },
  { title: "단호박러", tell: "짧고 확실하게 자기 기준을 말합니다.", patterns: ["안 됨", "끝", "내 기준"] },
  { title: "반전러", tell: "처음엔 한쪽처럼 말하다가 마지막에 반대로 꺾습니다.", patterns: ["처음엔", "근데", "결국"] },
  { title: "썸고수척", tell: "자기가 연애를 잘 아는 척하지만 허술합니다.", patterns: ["원래", "연애는", "타이밍"] },
  { title: "연애초보", tell: "확신 없이 주변 반응을 보고 따라가려 합니다.", patterns: ["잘 모르겠는데", "다들", "내가 이상한가"] },
  { title: "관찰자", tell: "다른 사람들의 말투나 반응을 보고 자기 의견을 얹습니다.", patterns: ["지금 보니까", "다들", "반응이"] },
  { title: "분위기메이커", tell: "갈등이 세지면 가볍게 웃기며 분위기를 풀려고 합니다.", patterns: ["일단", "웃기다", "진정"] },
  { title: "의심병러", tell: "별일 아니라는 말에도 숨은 의도를 의심합니다.", patterns: ["왜 굳이", "수상", "찝찝"] },
  { title: "평화주의자", tell: "싸움으로 번지는 걸 싫어해서 무난한 합의를 찾습니다.", patterns: ["싸우기 싫어서", "합의", "미리"] },
  { title: "자존심형", tell: "상처받아도 티 안 내려 하지만 말에서 자존심이 보입니다.", patterns: ["상관없다", "나도", "알아서"] },
  { title: "디테일집착러", tell: "장소, 숙소, 멤버 같은 세부 조건에 집착합니다.", patterns: ["숙소", "일정", "누구"] },
  { title: "감정숨김러", tell: "겉으로는 덤덤한데 말 끝에 삐짐이 묻어납니다.", patterns: ["괜찮아", "뭐", "알아서"] },
  { title: "도덕교과서형", tell: "맞고 틀림보다 예의와 배려를 중시합니다.", patterns: ["예의", "배려", "먼저"] },
  { title: "즉흥형", tell: "깊게 생각하기보다 그 순간 기분으로 답합니다.", patterns: ["지금은", "느낌상", "그냥"] },
  { title: "느린답장형", tell: "생각을 천천히 정리하고 한 박자 늦게 반응합니다.", patterns: ["생각해보니까", "음", "뒤늦게"] },
  { title: "투머치공감러", tell: "모두의 입장을 이해한다고 하다가 자기 마음도 털어놓습니다.", patterns: ["둘 다 이해", "근데 나는", "마음은"] },
];

fs.mkdirSync(JOB_DIR, { recursive: true });

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/ai-line") {
      const body = await readJson(req);
      const result = await generateLine(body);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "POST" && req.url === "/api/ai-lines") {
      const body = await readJson(req);
      const result = await generateLines(body);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "GET" && req.url === "/api/status") {
      const status = await bridgeStatus();
      sendJson(res, 200, status);
      return;
    }

    serveStatic(req, res);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      error: error.message,
      fallback: makeFallbackLine({ topic: "밸런스게임", personaTitle: "AI 참가자" }),
    });
  }
});

server.on("upgrade", handleUpgrade);

server.listen(PORT, HOST, () => {
  console.log(`진짜 사람 찾기 밸런스게임: http://localhost:${PORT}`);
  getLanUrls().forEach((url) => console.log(`LAN 접속 URL: ${url}`));
  console.log(`Codex tmux session: ${SESSION}`);
});

function createRoom() {
  return {
    phase: "waiting",
    topic: "",
    players: [],
    participants: [],
    messages: [],
    lobbyMessages: [],
    votes: {},
    scoreEvents: [],
    resultTitle: "",
    timerEndsAt: null,
    startingHumanIds: [],
    roundId: 0,
  };
}

function initDatabase() {
  const database = new DatabaseSync(DB_PATH);
  database.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS ai_scripts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic TEXT NOT NULL,
      persona_signature TEXT NOT NULL,
      lines_json TEXT NOT NULL,
      use_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(topic, persona_signature)
    );
    CREATE TABLE IF NOT EXISTS human_utterances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic TEXT NOT NULL,
      alias TEXT NOT NULL,
      user_name TEXT NOT NULL,
      text TEXT NOT NULL,
      round_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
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
    CREATE INDEX IF NOT EXISTS idx_human_utterances_topic_id
      ON human_utterances(topic, id);
  `);
  return database;
}

function getPersonaSignature(players = room.players) {
  return players
    .filter((player) => player.isAi)
    .map((player) => `${player.alias}:${player.persona?.title || ""}`)
    .sort()
    .join("|");
}

function getCachedAiScript(topic, players = room.players) {
  const signature = getPersonaSignature(players);
  const row = db.prepare("SELECT id, lines_json FROM ai_scripts WHERE topic = ? AND persona_signature = ?").get(topic, signature);
  if (!row) return [];

  try {
    const parsed = JSON.parse(row.lines_json);
    const lines = normalizeScriptLines(parsed);
    if (lines.length === 0) return [];
    db.prepare("UPDATE ai_scripts SET use_count = use_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(row.id);
    return lines;
  } catch {
    return [];
  }
}

function saveAiScript(topic, players, lines) {
  const signature = getPersonaSignature(players);
  db.prepare(`
    INSERT INTO ai_scripts (topic, persona_signature, lines_json, use_count)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(topic, persona_signature)
    DO UPDATE SET lines_json = excluded.lines_json, use_count = ai_scripts.use_count + 1, updated_at = CURRENT_TIMESTAMP
  `).run(topic, signature, JSON.stringify(lines));
}

function saveHumanUtterance(client, player, text) {
  db.prepare(`
    INSERT INTO human_utterances (topic, alias, user_name, text, round_id)
    VALUES (?, ?, ?, ?, ?)
  `).run(room.topic, player.alias, client.name, text, room.roundId);
}

function getHumanStyleSamples(topic) {
  return db.prepare(`
    SELECT text FROM human_utterances
    WHERE topic = ?
    ORDER BY id DESC
    LIMIT 12
  `).all(topic).map((row) => row.text);
}

function getReadyTopicsInQuestionOrder() {
  const rows = db.prepare(`
    SELECT topic
    FROM (
      SELECT topic, persona_title
      FROM ai_persona_script_sets
      GROUP BY topic, persona_title
      HAVING COUNT(DISTINCT set_index) >= ?
    )
    GROUP BY topic
    HAVING COUNT(*) >= ?
  `).all(PREBUILT_READY_SET_COUNT, AI_COUNT);
  const readyTopics = new Set(rows.map((row) => row.topic));
  return QUESTIONS.filter((topic) => readyTopics.has(topic));
}

function pickGameTopic() {
  const readyTopics = getReadyTopicsInQuestionOrder();
  const topics = readyTopics.length > 0 ? readyTopics : QUESTIONS;
  if (topics.length === 0) return "";

  const topic = topics[nextTopicIndex % topics.length];
  nextTopicIndex = (nextTopicIndex + 1) % topics.length;
  return topic;
}

function selectPersonaPoolForTopic(topic) {
  const completedRows = db.prepare(`
    SELECT persona_title
    FROM ai_persona_script_sets
    WHERE topic = ?
    GROUP BY persona_title
    HAVING COUNT(DISTINCT set_index) >= ?
  `).all(topic, PREBUILT_READY_SET_COUNT);
  const completedTitles = new Set(completedRows.map((row) => row.persona_title));
  const completed = shuffleServer(PERSONAS.filter((persona) => completedTitles.has(persona.title)));
  const fallback = shuffleServer(PERSONAS.filter((persona) => !completedTitles.has(persona.title)));
  return [...completed, ...fallback];
}

function getPrebuiltRoundScript(topic, players = room.players) {
  const aiPlayers = players.filter((player) => player.isAi);
  if (aiPlayers.length === 0) return [];

  const lines = [];
  const selectedRows = [];
  const lookup = db.prepare(`
    SELECT id, lines_json
    FROM ai_persona_script_sets
    WHERE topic = ? AND persona_title = ?
    ORDER BY RANDOM()
    LIMIT 1
  `);

  for (const player of aiPlayers) {
    const row = lookup.get(topic, player.persona?.title || "");
    if (!row) return [];

    try {
      const personaLines = normalizePersonaScriptLines(JSON.parse(row.lines_json), player.alias);
      if (personaLines.length < 3) return [];
      selectedRows.push(row.id);
      lines.push(...personaLines);
    } catch {
      return [];
    }
  }

  const updateUseCount = db.prepare(`
    UPDATE ai_persona_script_sets
    SET use_count = use_count + 1, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  selectedRows.forEach((id) => updateUseCount.run(id));

  return lines
    .sort((a, b) => a.at - b.at)
    .slice(0, 54);
}

function handleUpgrade(req, socket) {
  if (req.url !== "/ws") {
    socket.destroy();
    return;
  }

  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash("sha1")
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest("base64");

  socket.write(
    [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "",
      "",
    ].join("\r\n"),
  );

  const client = {
    id: crypto.randomUUID(),
    sessionId: "",
    admin: false,
    name: "",
    score: 0,
    joinedAt: Date.now(),
    lastChatText: "",
    lastChatAt: 0,
    lastLobbyChatText: "",
    lastLobbyChatAt: 0,
    ready: false,
    socket,
  };
  clients.set(client.id, client);

  socket.on("data", (chunk) => {
    for (const message of decodeWebSocketFrames(chunk)) {
      handleSocketMessage(client, message);
    }
  });
  socket.on("close", () => removeClient(client));
  socket.on("error", () => removeClient(client));

  sendToClient(client, "hello", { clientId: client.id });
  sendRoomState();
}

function handleSocketMessage(client, raw) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    return;
  }

  if (message.type === "join") {
    if (!attachSession(client, message.sessionId, message.name, message.admin)) return;
    sendRoomState();
    return;
  }

  if (!client.name) return;

  if (message.type === "ready") {
    if (room.phase !== "waiting" && room.phase !== "result") return;
    client.ready = true;
    persistClientSession(client);
    maybeStartNextRound();
    return;
  }

  if (message.type === "chat") {
    addHumanChat(client, message.text);
    return;
  }

  if (message.type === "lobby_chat") {
    addLobbyChat(client, message.text);
    return;
  }

  if (message.type === "vote") {
    if (room.phase !== "voting") return;
    recordVote(client, message.names || message.name);
    sendRoomState();
    return;
  }

  if (message.type === "kick") {
    kickClient(client, message.clientId);
    return;
  }

  if (message.type === "reveal") {
    finishVoting();
    return;
  }

  if (message.type === "reset") {
    clearServerAiTimers();
    const lobbyMessages = room.lobbyMessages;
    room = createRoom();
    room.lobbyMessages = lobbyMessages;
    sendRoomState();
    maybeStartNextRound();
    return;
  }

}

function attachSession(client, sessionId, name, admin = false) {
  const cleanSessionId = sanitizeSessionId(sessionId) || crypto.randomUUID();
  const cleanName = sanitizeName(name);
  const saved = sessions.get(cleanSessionId);
  const previousId = client.id;
  const existing = clients.get(cleanSessionId);

  if (kickedSessions.has(cleanSessionId)) {
    sendToClient(client, "kicked", { reason: "강퇴된 세션입니다." });
    client.socket.destroy();
    return false;
  }

  if (existing && existing !== client) {
    existing.socket.destroy();
    clients.delete(cleanSessionId);
  }

  if (previousId !== cleanSessionId) {
    clients.delete(previousId);
    client.id = cleanSessionId;
    clients.set(client.id, client);
  }

  client.sessionId = cleanSessionId;
  client.admin = Boolean(admin);
  client.name = cleanName || saved?.name || client.name;
  client.score = saved?.score || client.score;
  client.ready = Boolean(saved?.ready);

  persistClientSession(client);
  sendToClient(client, "session", { sessionId: cleanSessionId });
  return true;
}

function persistClientSession(client) {
  if (!client.sessionId || !client.name) return;
  sessions.set(client.sessionId, {
    name: client.name,
    score: client.score,
    ready: client.ready,
    joinedAt: client.joinedAt,
  });
}

function sanitizeSessionId(value) {
  return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}

function kickClient(adminClient, targetId) {
  if (!adminClient.admin) return;
  const target = clients.get(sanitizeSessionId(targetId));
  if (!target || target.id === adminClient.id) return;

  kickedSessions.add(target.id);
  sessions.delete(target.id);
  clients.delete(target.id);
  delete room.votes[target.id];
  room.participants = room.participants.filter((participant) => participant.id !== target.id);
  room.players = room.players.filter((player) => player.clientId !== target.id);
  if (!target.socket.destroyed) {
    sendToClient(target, "kicked", { reason: "관리자에 의해 강퇴되었습니다." });
    target.socket.destroy();
  }
  sendRoomState();
}

function maybeStartNextRound() {
  if (room.phase !== "waiting" && room.phase !== "result") return;
  const namedClients = getPlayableClients();
  const readyClients = namedClients.filter((client) => client.ready);
  const waitingMessage = getWaitingMessage(namedClients, readyClients);
  if (waitingMessage) {
    if (room.phase === "waiting") {
      room.topic = "";
      room.players = [];
      room.participants = [];
      room.messages = [{
        speaker: "게임 진행자",
        text: waitingMessage,
        isAi: false,
        isSystem: true,
      }];
      room.votes = {};
      room.scoreEvents = [];
      room.timerEndsAt = null;
      room.startingHumanIds = [];
    } else {
      room.timerEndsAt = null;
    }
    sendRoomState();
    return;
  }

  beginStartingCountdown(readyClients);
}

function getPlayableClients() {
  return [...clients.values()].filter((client) => client.name && !client.admin);
}

function getWaitingMessage(namedClients, readyClients) {
  if (namedClients.length < MIN_HUMANS) return `최소 ${MIN_HUMANS}명이 접속하고 전원 레디해야 시작합니다.`;
  if (readyClients.length < namedClients.length) return `${readyClients.length}/${namedClients.length}명 레디 중입니다. 대기자 전원이 레디하면 시작합니다.`;
  return "";
}

function getEligibleHumans(readyClients) {
  return shuffleServer(readyClients
    .sort((a, b) => a.joinedAt - b.joinedAt))
    .slice(0, ROUND_HUMANS);
}

function beginStartingCountdown(readyClients) {
  const selectedHumans = getEligibleHumans(readyClients);
  room.phase = "starting";
  room.topic = "";
  room.players = [];
  room.participants = [];
  room.messages = [{
    speaker: "게임 진행자",
    text: `${formatSeconds(STARTING_MS)} 후 게임이 시작됩니다.`,
    isAi: false,
    isSystem: true,
  }];
  room.votes = {};
  room.scoreEvents = [];
  room.resultTitle = "";
  room.timerEndsAt = Date.now() + STARTING_MS;
  room.startingHumanIds = selectedHumans.map((client) => client.id);
  sendRoomState();

  scheduleServerTimer(() => {
    if (room.phase !== "starting") return;
    const humans = room.startingHumanIds.map((id) => clients.get(id)).filter((client) => client?.name);
    if (humans.length < MIN_HUMANS) {
      room.phase = "waiting";
      room.timerEndsAt = null;
      room.startingHumanIds = [];
      maybeStartNextRound();
      return;
    }
    startSocketGame(humans);
  }, STARTING_MS);
}

function startSocketGame(humanClients) {
  clearServerAiTimers();
  for (const client of clients.values()) {
    client.ready = false;
    persistClientSession(client);
  }

  const topic = pickGameTopic().slice(0, 180);
  const aliases = shuffleServer(SOLO_NAMES);
  const humanAliasByClient = new Map();
  const players = humanClients.map((client, index) => {
    const alias = aliases[index];
    humanAliasByClient.set(client.id, alias);
    return {
      name: alias,
      userName: client.name,
      score: client.score,
      alias,
      clientId: client.id,
      isAi: false,
      persona: null,
    };
  });
  const personaPool = selectPersonaPoolForTopic(topic);
  const aiAliases = aliases.slice(humanClients.length, humanClients.length + AI_COUNT);

  aiAliases.forEach((alias, index) => {
    players.push({
      name: alias,
      userName: "",
      score: 0,
      alias,
      clientId: null,
      isAi: true,
      persona: personaPool[index % personaPool.length],
    });
  });

  room = {
    phase: "preparing",
    topic,
    players: shuffleServer(players),
    participants: humanClients.map((client) => ({
      id: client.id,
      name: client.name,
      score: client.score,
      alias: humanAliasByClient.get(client.id),
    })),
    messages: [
      {
        speaker: "게임 진행자",
        text: "AI 참가자들이 2분 동안 할 말을 준비하고 있습니다. 준비가 끝나면 게임이 시작됩니다.",
        isAi: false,
        isSystem: true,
      },
    ],
    lobbyMessages: room.lobbyMessages,
    votes: {},
    scoreEvents: [],
    resultTitle: "",
    timerEndsAt: null,
    startingHumanIds: [],
    roundId: room.roundId + 1,
  };

  sendRoomState();
  requestAiScriptForRound(room.roundId);
}

function addHumanChat(client, text) {
  if (room.phase !== "playing") return;
  const player = room.players.find((item) => item.clientId === client.id && !item.isAi);
  if (!player) return;

  const clean = String(text || "").trim().slice(0, 220);
  if (!clean) return;
  const now = Date.now();
  if (now - client.lastChatAt < 800) {
    if (clean === client.lastChatText || client.lastChatText.endsWith(clean)) return;
  }
  client.lastChatText = clean;
  client.lastChatAt = now;
  saveHumanUtterance(client, player, clean);

  room.messages.push({
    speaker: player.alias,
    text: clean,
    isAi: false,
    isSystem: false,
  });
  sendRoomState();

  // AI 발화는 라운드 시작 때 받은 스크립트를 시간표대로 출력한다.
}

function addLobbyChat(client, text) {
  const clean = String(text || "").trim().slice(0, 180);
  if (!clean) return;
  const now = Date.now();
  if (now - client.lastLobbyChatAt < 800) {
    if (clean === client.lastLobbyChatText || client.lastLobbyChatText.endsWith(clean)) return;
  }
  client.lastLobbyChatText = clean;
  client.lastLobbyChatAt = now;

  room.lobbyMessages.push({
    speaker: client.name,
    text: clean,
  });
  room.lobbyMessages = room.lobbyMessages.slice(-80);
  sendRoomState();
}

function beginVoting(roundId) {
  if (room.phase !== "playing" || room.roundId !== roundId) return;
  clearServerAiTimers();
  room.phase = "voting";
  room.timerEndsAt = Date.now() + VOTE_MS;
  room.messages.push({
    speaker: "게임 진행자",
    text: "투표 시간입니다. 관전자와 대기자는 10초 안에 진짜 사람 같은 이름을 최대 2명까지 고르세요.",
    isAi: false,
    isSystem: true,
  });
  sendRoomState();
  scheduleServerTimer(() => finishVoting(roundId), VOTE_MS);
}

function recordVote(client, rawNames) {
  if (room.participants.some((participant) => participant.id === client.id)) return;
  const names = Array.isArray(rawNames) ? rawNames : [rawNames];
  const validNames = new Set(room.players.map((player) => player.alias));
  const cleanNames = [];

  for (const name of names) {
    const clean = sanitizeName(name);
    if (!validNames.has(clean) || cleanNames.includes(clean)) continue;
    cleanNames.push(clean);
    if (cleanNames.length >= ROUND_HUMANS) break;
  }

  if (cleanNames.length === 0) {
    delete room.votes[client.id];
    return;
  }

  room.votes[client.id] = cleanNames;
}

function finishVoting(roundId = room.roundId) {
  if (room.phase !== "voting" || room.roundId !== roundId) return;
  clearServerAiTimers();

  const humanPlayers = room.players.filter((player) => !player.isAi);
  const humanAliases = new Set(humanPlayers.map((player) => player.alias));
  const voteCounts = Object.fromEntries(room.players.map((player) => [player.alias, 0]));
  const scoreEvents = [];
  let fullCorrectCount = 0;
  let partialCorrectCount = 0;

  for (const aliases of Object.values(room.votes)) {
    const selected = Array.isArray(aliases) ? aliases : [aliases];
    selected.forEach((alias) => {
      if (voteCounts[alias] !== undefined) voteCounts[alias] += 1;
    });
  }

  for (const [clientId, aliases] of Object.entries(room.votes)) {
    const client = clients.get(clientId);
    if (!client) continue;
    const selected = Array.isArray(aliases) ? aliases : [aliases];
    const correctAliases = selected.filter((alias) => humanAliases.has(alias));
    const uniqueCorrectCount = new Set(correctAliases).size;
    const points = uniqueCorrectCount >= ROUND_HUMANS ? 3 : uniqueCorrectCount === 1 ? 1 : 0;
    if (points === 0) continue;

    client.score += points;
    persistClientSession(client);
    if (points === 3) fullCorrectCount += 1;
    else partialCorrectCount += 1;
    scoreEvents.push({
      clientId,
      name: client.name,
      alias: "",
      points,
      reason: points === 3 ? "진짜 사람 2명을 모두 맞힘" : "진짜 사람 1명을 맞힘",
    });
  }

  const lowestHumanVoteCount = Math.min(...humanPlayers.map((player) => voteCounts[player.alias] || 0));
  for (const player of humanPlayers) {
    if ((voteCounts[player.alias] || 0) !== lowestHumanVoteCount) continue;
    const client = clients.get(player.clientId);
    if (!client) continue;

    client.score += 2;
    persistClientSession(client);
    scoreEvents.push({
      clientId: client.id,
      name: client.name,
      alias: player.alias,
      points: 2,
      reason: "대화 참여자 중 가장 적게 의심받음",
    });
  }

  room.phase = "result";
  room.resultTitle = fullCorrectCount > 0
    ? `${fullCorrectCount}명이 진짜 사람 2명을 모두 맞혔습니다`
    : partialCorrectCount > 0
      ? `${partialCorrectCount}명이 진짜 사람 1명을 맞혔습니다`
      : "아무도 진짜 사람을 맞히지 못했습니다";
  room.timerEndsAt = null;
  room.scoreEvents = scoreEvents;
  room.participants = room.participants.map((participant) => ({
    ...participant,
    score: clients.get(participant.id)?.score || participant.score,
  }));
  sendRoomState();
}

function requestAiScriptForRound(roundId) {
  const aiPlayers = room.players.filter((player) => player.isAi);
  if (aiPlayers.length === 0) return;

  const prebuilt = getPrebuiltRoundScript(room.topic, room.players);
  if (prebuilt.length > 0) {
    beginPreparedGame(roundId, prebuilt, "prebuilt-db");
    return;
  }

  const cached = getCachedAiScript(room.topic, room.players);
  if (cached.length > 0) {
    beginPreparedGame(roundId, cached, "codex-cache");
    return;
  }

  generateRoundScript(roundId)
    .then((lines) => {
      saveAiScript(room.topic, room.players, lines);
      beginPreparedGame(roundId, lines, "codex-direct");
    })
    .catch((error) => {
      if (room.phase !== "preparing" || room.roundId !== roundId) return;
      room.messages.push({
        speaker: "게임 진행자",
        text: `AI 스크립트 준비에 실패했습니다: ${error.message}`,
        isAi: false,
        isSystem: true,
      });
      sendRoomState();
    });
}

async function generateRoundScript(roundId) {
  const prompt = buildRoundScriptPrompt(roundId);
  const output = await execFilePromise(
    CODEX_BIN,
    [
      "exec",
      "--sandbox",
      "read-only",
      "--color",
      "never",
      "-C",
      ROOT,
      "-",
    ],
    {
      input: prompt,
      timeout: Number(process.env.CODEX_SCRIPT_TIMEOUT_MS || 120000),
    },
  );
  const lines = parseScriptResponse(output);
  if (lines.length === 0) throw new Error("Codex returned no valid script lines.");
  return lines;
}

function parseScriptResponse(output) {
  const cleaned = output
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  const candidates = [
    cleaned,
    cleaned.slice(cleaned.indexOf("["), cleaned.lastIndexOf("]") + 1),
    cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      return normalizeScriptLines(Array.isArray(parsed) ? parsed : parsed.lines);
    } catch {
      // Try next JSON candidate.
    }
  }

  return [];
}

function beginPreparedGame(roundId, lines, source = "codex-direct") {
  if (room.phase !== "preparing" || room.roundId !== roundId) return;
  const scheduledLines = randomizeAiLineTimings(lines);
  room.phase = "playing";
  room.timerEndsAt = Date.now() + GAME_MS;
  room.messages = [
    {
      speaker: "게임 진행자",
      text: `${formatSeconds(GAME_MS)} 동안 대화합니다. 이후 10초 동안 진짜 사람을 투표하세요.`,
      isAi: false,
      isSystem: true,
    },
    {
      speaker: "게임 진행자",
      text: pickServer(OPENINGS),
      isAi: false,
      isSystem: true,
    },
  ];
  sendRoomState();
  scheduleAiScriptLines(roundId, scheduledLines, source);
  scheduleServerTimer(() => beginVoting(roundId), GAME_MS);
}

function randomizeAiLineTimings(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return [];
  const bySpeaker = new Map();

  [...lines]
    .sort((a, b) => a.at - b.at)
    .forEach((line) => {
      const speaker = sanitizeName(line.speaker);
      if (!speaker) return;
      if (!bySpeaker.has(speaker)) bySpeaker.set(speaker, []);
      bySpeaker.get(speaker).push({ ...line, speaker });
    });

  const profiles = [
    { firstMin: 5000, firstMax: 18000, gapMin: 2800, gapMax: 9000, burstChance: 0.42 },
    { firstMin: 7000, firstMax: 28000, gapMin: 7500, gapMax: 18000, burstChance: 0.18 },
    { firstMin: 12000, firstMax: 42000, gapMin: 14000, gapMax: 30000, burstChance: 0.08 },
  ];

  const timedLines = [];
  for (const speakerLines of bySpeaker.values()) {
    const profile = pickServer(profiles);
    let at = randomIntServer(profile.firstMin, profile.firstMax);

    speakerLines.forEach((line, index) => {
      if (index > 0) {
        const burst = Math.random() < profile.burstChance;
        at += burst
          ? randomIntServer(2200, 5600)
          : randomIntServer(profile.gapMin, profile.gapMax);
        at += randomIntServer(AI_GAP_EXTRA_MIN_MS, AI_GAP_EXTRA_MAX_MS);
      }

      if (at < GAME_MS - 1500) {
        timedLines.push({ ...line, at: at + randomIntServer(-450, 900) });
      }
    });
  }

  if (timedLines.length === 0) return [];
  const firstAt = Math.min(...timedLines.map((line) => Math.max(0, Number(line.at || 0))));
  const targetFirstAt = randomIntServer(AI_FIRST_LINE_MIN_MS, AI_FIRST_LINE_MAX_MS);
  const offset = firstAt > targetFirstAt ? targetFirstAt - firstAt : 0;

  return timedLines
    .map((line) => ({
      ...line,
      at: Math.min(GAME_MS - 1500, Math.max(AI_FIRST_LINE_MIN_MS, Number(line.at || 0) + offset)),
    }))
    .sort((a, b) => a.at - b.at)
    .slice(0, 54);
}

function normalizePersonaScriptLines(lines, speaker) {
  if (!Array.isArray(lines)) return [];
  return lines
    .map((line) => ({
      at: Math.max(800, Math.min(GAME_MS - 2500, Number(line?.at || line?.time || 0))),
      speaker,
      text: normalizeCodexLine(line?.text || ""),
    }))
    .filter((line) => line.text)
    .sort((a, b) => a.at - b.at)
    .slice(0, 10);
}

function normalizeScriptLines(lines) {
  if (!Array.isArray(lines)) return [];
  const aiNames = new Set(room.players.filter((player) => player.isAi).map((player) => player.name));
  return lines
    .map((line) => ({
      at: Math.max(800, Math.min(GAME_MS - 2500, Number(line?.at || line?.time || 0))),
      speaker: sanitizeName(line?.speaker),
      text: normalizeCodexLine(line?.text || ""),
    }))
    .filter((line) => aiNames.has(line.speaker) && line.text)
    .sort((a, b) => a.at - b.at)
    .slice(0, 48);
}

function scheduleAiScriptLines(roundId, lines, source) {
  if (room.phase !== "playing" || room.roundId !== roundId) return;
  lines.forEach((line) => {
    scheduleServerTimer(() => {
      if (room.phase !== "playing" || room.roundId !== roundId) return;
      room.messages.push({
        speaker: line.speaker,
        text: line.text,
        isAi: true,
        isSystem: false,
      });
      sendRoomState();
    }, line.at);
  });

  room.messages.push({
    speaker: "게임 진행자",
    text: source === "prebuilt-db"
      ? "미리 준비된 AI 대화 세트를 불러왔습니다."
      : source === "codex-cache"
        ? "캐시된 AI 대화 흐름을 불러왔습니다."
        : "AI 참가자들이 대화 흐름을 잡았습니다.",
    isAi: false,
    isSystem: true,
  });
  sendRoomState();
}

function scheduleServerAiBurst(options = {}) {
  if (room.phase !== "playing") return;
  const delay = options.initialDelay || randomIntServer(900, 2600);
  const roundId = room.roundId;
  scheduleServerTimer(() => runServerAiBurst(roundId, options), delay);
}

async function runServerAiBurst(roundId, options = {}) {
  if (room.phase !== "playing" || roundId !== room.roundId) return;
  const aiPlayers = room.players.filter((player) => player.isAi);
  if (aiPlayers.length === 0) return;

  const max = options.max || 4;
  const min = options.min || 1;
  const count = Math.min(aiPlayers.length, randomIntServer(min, Math.min(max, Math.max(min, aiPlayers.length))));
  const speakers = shuffleServer(aiPlayers).slice(0, count);

  const result = await generateLines({
    topic: room.topic,
    speakers: speakers.map((player) => ({
      name: player.name,
      personaTitle: player.persona.title,
      personaTell: player.persona.tell,
    })),
    players: room.players.map(({ name, isAi }) => ({ name, isAi })),
    messages: room.messages.map(({ speaker, text, isAi }) => ({ speaker, text, isAi })),
  });

  result.lines.forEach((line, index) => {
    const delay = getServerAiDisplayDelay(index, options);
    scheduleServerTimer(() => {
      if (room.phase !== "playing" || roundId !== room.roundId) return;
      room.messages.push({
        speaker: line.speaker,
        text: line.text,
        isAi: true,
        isSystem: false,
      });
      sendRoomState();
    }, delay);
  });

  if (options.chain) {
    scheduleServerAiBurst({
      min: 2,
      max: 4,
      initialDelay: randomIntServer(3200, 5600),
      spread: 2400,
      chain: true,
    });
  }
}

function publicRoomFor(client) {
  const playerForClient = room.players.find((player) => player.clientId === client.id && !player.isAi);
  const canChat = room.phase === "playing" && Boolean(playerForClient);
  const canVote = room.phase === "voting" && Boolean(client.name) && !room.participants.some((participant) => participant.id === client.id);
  const reveal = room.phase === "result";
  const scoreEvents = room.scoreEvents || [];
  const voteEntries = Object.entries(room.votes).flatMap(([clientId, aliases]) => {
    const selected = Array.isArray(aliases) ? aliases : [aliases];
    return selected.map((alias) => ({
      voter: clients.get(clientId)?.name || "알 수 없음",
      clientId,
      alias,
    }));
  });

  return {
    phase: room.phase,
    topic: room.topic,
    resultTitle: room.resultTitle,
    timerEndsAt: room.timerEndsAt,
    onlineUsers: [...clients.values()].filter((item) => item.name).map((item) => ({
      id: client.admin ? item.id : "",
      name: item.name,
      score: item.score,
      active: room.participants.some((participant) => participant.id === item.id),
      ready: item.ready,
      admin: item.admin,
    })),
    leaderboard: getLeaderboard(),
    readyCount: getPlayableClients().filter((item) => item.ready).length,
    readyNeeded: getPlayableClients().length,
    participants: room.participants,
    canChat,
    canVote,
    isAdmin: client.admin,
    myReady: client.ready,
    myId: client.id,
    myName: client.name,
    myAlias: playerForClient?.alias || "",
    selectedVotes: room.votes[client.id] || [],
    voteEntries: reveal ? voteEntries : [],
    scoreEvents: reveal ? scoreEvents.map((event) => ({
      name: event.name,
      alias: event.alias,
      points: event.points,
      reason: event.reason,
    })) : [],
    players: room.players.map((player) => ({
      name: player.name,
      identity: reveal ? (player.isAi ? "AI" : "Real Human") : "Player",
      description: reveal ? getPlayerQuoteSummary(player.name) : "",
      voteCount: reveal ? voteEntries.filter((entry) => entry.alias === player.alias).length : 0,
      earnedPoints: reveal
        ? scoreEvents
            .filter((event) => event.alias === player.alias || (!event.alias && event.name === player.userName))
            .reduce((sum, event) => sum + event.points, 0)
        : 0,
      scoreReasons: reveal
        ? scoreEvents
            .filter((event) => event.alias === player.alias || (!event.alias && event.name === player.userName))
            .map((event) => `${event.reason} +${event.points}`)
        : [],
    })),
    messages: room.messages.map((message) => ({
      speaker: message.speaker,
      text: message.text,
      isAi: reveal ? message.isAi : false,
      isSystem: message.isSystem,
    })),
    lobbyMessages: room.lobbyMessages,
  };
}

function getLeaderboard() {
  const entries = new Map();

  for (const [sessionId, session] of sessions.entries()) {
    if (!session.name) continue;
    entries.set(sessionId, {
      name: session.name,
      score: Number(session.score || 0),
    });
  }

  for (const client of clients.values()) {
    if (!client.name || client.admin) continue;
    entries.set(client.id, {
      name: client.name,
      score: Number(client.score || 0),
    });
  }

  return [...entries.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ko"))
    .slice(0, 5);
}

function sendRoomState() {
  for (const client of clients.values()) {
    sendToClient(client, "state", publicRoomFor(client));
  }
}

function getPlayerQuoteSummary(name) {
  const quotes = room.messages
    .filter((message) => message.speaker === name && !message.isSystem)
    .map((message) => message.text)
    .filter(Boolean)
    .slice(0, 4);

  return quotes.length
    ? quotes.map((quote) => `“${quote}”`).join("\n")
    : "이번 라운드에서는 발언이 없었습니다.";
}

function sendToClient(client, type, payload) {
  if (client.socket.destroyed) return;
  client.socket.write(encodeWebSocketFrame(JSON.stringify({ type, ...payload })));
}

function removeClient(client) {
  if (clients.get(client.id) !== client) return;
  persistClientSession(client);
  clients.delete(client.id);
  sendRoomState();
  maybeStartNextRound();
}

function decodeWebSocketFrames(buffer) {
  const messages = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const first = buffer[offset++];
    const second = buffer[offset++];
    const opcode = first & 0x0f;
    const masked = Boolean(second & 0x80);
    let length = second & 0x7f;

    if (length === 126) {
      if (offset + 2 > buffer.length) break;
      length = buffer.readUInt16BE(offset);
      offset += 2;
    } else if (length === 127) {
      if (offset + 8 > buffer.length) break;
      const high = buffer.readUInt32BE(offset);
      const low = buffer.readUInt32BE(offset + 4);
      length = high * 2 ** 32 + low;
      offset += 8;
    }

    let mask;
    if (masked) {
      if (offset + 4 > buffer.length) break;
      mask = buffer.subarray(offset, offset + 4);
      offset += 4;
    }

    if (offset + length > buffer.length) break;
    const payload = Buffer.from(buffer.subarray(offset, offset + length));
    offset += length;

    if (masked) {
      for (let index = 0; index < payload.length; index += 1) {
        payload[index] ^= mask[index % 4];
      }
    }

    if (opcode === 0x8) break;
    if (opcode === 0x1) messages.push(payload.toString("utf8"));
  }

  return messages;
}

function encodeWebSocketFrame(text) {
  const payload = Buffer.from(text);
  const header = [];
  header.push(0x81);

  if (payload.length < 126) {
    header.push(payload.length);
  } else if (payload.length < 65536) {
    header.push(126, (payload.length >> 8) & 0xff, payload.length & 0xff);
  } else {
    const length = BigInt(payload.length);
    header.push(127);
    for (let shift = 56n; shift >= 0n; shift -= 8n) {
      header.push(Number((length >> shift) & 0xffn));
    }
  }

  return Buffer.concat([Buffer.from(header), payload]);
}

function sanitizeName(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 16);
}

function scheduleServerTimer(callback, delay) {
  const timer = setTimeout(() => {
    aiTimers.delete(timer);
    callback();
  }, delay);
  aiTimers.add(timer);
}

function clearServerAiTimers() {
  aiTimers.forEach((timer) => clearTimeout(timer));
  aiTimers.clear();
}

function getServerAiDisplayDelay(index, options = {}) {
  const spread = options.spread || 7800;
  const base = options.firstMessageDelay || randomIntServer(800, 2600);
  return base + index * randomIntServer(2400, Math.max(2600, spread));
}

function randomIntServer(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffleServer(items) {
  return items
    .map((value) => ({ value, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ value }) => value);
}

function pickServer(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function loadQuestions() {
  try {
    const source = fs.readFileSync(path.join(ROOT, "questions.js"), "utf8");
    const match = source.match(/\[[\s\S]*\]/);
    if (!match) throw new Error("question array not found");
    const questions = JSON.parse(match[0]);
    if (Array.isArray(questions) && questions.length) return questions;
  } catch {
    // Fall through to a safe default question.
  }

  return ["내 애인이 이성 친구와 단둘이 1박 여행 가기: 허락한다 vs 안 한다"];
}

function formatSeconds(ms) {
  return `${Math.round(ms / 1000)}초`;
}

function getLanUrls() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((item) => item && item.family === "IPv4" && !item.internal)
    .map((item) => `http://${item.address}:${PORT}`);
}

async function generateLine(payload) {
  const prompt = buildPrompt(payload);

  try {
    const text = await enqueueCodexJob(() => runCodexInTmux(prompt));
    const clean = normalizeCodexLine(text);
    if (clean) {
      return { ok: true, source: "codex-tmux", text: clean, session: SESSION };
    }
  } catch (error) {
    return {
      ok: false,
      source: "local-fallback",
      text: makeFallbackLine(payload),
      error: error.message,
      session: SESSION,
    };
  }

  return {
    ok: false,
    source: "local-fallback",
    text: makeFallbackLine(payload),
    error: "Codex returned an empty response.",
    session: SESSION,
  };
}

async function generateLines(payload) {
  const speakers = Array.isArray(payload.speakers) ? payload.speakers.slice(0, 6) : [];
  if (speakers.length === 0) {
    return { ok: true, source: "codex-tmux", lines: [], session: SESSION };
  }

  const prompt = buildBatchPrompt(payload, speakers);

  try {
    const text = await enqueueCodexJob(() => runCodexInTmux(prompt));
    const lines = parseBatchLines(text, speakers, payload);
    return { ok: true, source: "codex-tmux", lines, session: SESSION };
  } catch (error) {
    return {
      ok: false,
      source: "local-fallback",
      lines: speakers.map((speaker) => ({
        speaker: speaker.name,
        text: makeFallbackLine({ ...payload, personaTitle: speaker.personaTitle }),
      })),
      error: error.message,
      session: SESSION,
    };
  }
}

function buildPrompt(payload) {
  const messages = Array.isArray(payload.messages) ? payload.messages.slice(-14) : [];
  const players = Array.isArray(payload.players) ? payload.players : [];
  const humanNames = players.filter((player) => !player.isAi).map((player) => player.name);
  const transcript = messages
    .map((message) => `${message.speaker}: ${message.text}`)
    .join("\n");

  return [
    "너는 사내 해커톤 데모용 게임 '진짜 사람 찾기 밸런스게임'에 참여한 AI 참가자다.",
    "아래 대화 맥락을 읽고, 다음 한 줄 반응만 작성하라.",
    "",
    "규칙:",
    "- 한국어로 말한다.",
    "- 1문장 또는 2문장, 총 70자 이내.",
    "- 네가 AI라는 사실을 절대 밝히지 않는다.",
    "- 목표는 AI들 사이에 섞인 진짜 유저처럼 보이는 것이다.",
    "- 연애 상담 전문가, 유튜버, 심리 분석가처럼 말하지 않는다.",
    "- 친구들끼리 밸런스게임 하는 말투로 자연스럽게 말한다.",
    "- 너무 논리적으로 정리하지 말고, 살짝 망설임이나 장난기를 섞는다.",
    "- '존중', '신뢰', '경계선', '커뮤니케이션' 같은 상담식 단어를 남발하지 않는다.",
    "- 출력에는 반응 내용만 쓴다. 이름, 따옴표, 접두사, 해설, 마크다운은 금지.",
    "",
    `밸런스 질문: ${payload.topic || "정해지지 않음"}`,
    `발언할 참가자 이름: ${payload.speaker || "AI 참가자"}`,
    `페르소나: ${payload.personaTitle || "친구들 사이에 자연스럽게 섞인 참가자"}`,
    `페르소나 힌트: ${payload.personaTell || "자연스럽게 의견을 낸다."}`,
    `진짜 유저 명단(너만 알고 있음): ${humanNames.join(", ") || "비공개"}`,
    "",
    "현재 대화 로그:",
    transcript || "(아직 발언 없음)",
    "",
    "다음 발언:",
  ].join("\n");
}

function buildBatchPrompt(payload, speakers) {
  const messages = Array.isArray(payload.messages) ? payload.messages.slice(-16) : [];
  const players = Array.isArray(payload.players) ? payload.players : [];
  const humanNames = players.filter((player) => !player.isAi).map((player) => player.name);
  const transcript = messages
    .map((message) => `${message.speaker}: ${message.text}`)
    .join("\n");
  const speakerSpec = speakers
    .map(
      (speaker, index) =>
        `${index + 1}. ${speaker.name} / ${speaker.personaTitle}: ${speaker.personaTell}`,
    )
    .join("\n");

  return [
    "너는 사내 해커톤 데모용 게임 '진짜 사람 찾기 밸런스게임'에 참여한 여러 AI 참가자의 대사를 만든다.",
    "아래 대화 맥락을 읽고, 지정된 AI 참가자마다 다음 한 줄 반응을 작성하라.",
    "",
    "규칙:",
    "- 한국어로 말한다.",
    "- 각 참가자마다 1문장, 70자 이내.",
    "- AI라는 사실을 절대 밝히지 않는다.",
    "- AI들끼리 서로 너무 비슷하게 말하지 않는다.",
    "- 친구들끼리 밸런스게임 하는 말투로 자연스럽게 말한다.",
    "- 상담가, 유튜버, 심리 분석가처럼 말하지 않는다.",
    "- 출력은 JSON 배열만 쓴다. 마크다운, 설명, 코드블록 금지.",
    '- JSON 형식: [{"speaker":"이름","text":"대사"}]',
    "",
    `밸런스 질문: ${payload.topic || "정해지지 않음"}`,
    `진짜 유저 명단(너만 알고 있음): ${humanNames.join(", ") || "비공개"}`,
    "",
    "대사를 만들 AI 참가자:",
    speakerSpec,
    "",
    "현재 대화 로그:",
    transcript || "(아직 발언 없음)",
    "",
    "JSON 배열:",
  ].join("\n");
}

function parseBatchLines(text, speakers, payload) {
  const cleaned = text
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      const byName = new Map(
        parsed
          .filter((item) => item && typeof item.speaker === "string" && typeof item.text === "string")
          .map((item) => [item.speaker, normalizeCodexLine(item.text)]),
      );

      return speakers.map((speaker) => ({
        speaker: speaker.name,
        text:
          byName.get(speaker.name) ||
          makeFallbackLine({ ...payload, personaTitle: speaker.personaTitle }),
      }));
    }
  } catch {
    const roughLines = cleaned
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (roughLines.length >= speakers.length) {
      return speakers.map((speaker, index) => ({
        speaker: speaker.name,
        text: normalizeCodexLine(roughLines[index].replace(/^[-*\d.)\s]+/, "")),
      }));
    }
  }

  return speakers.map((speaker) => ({
    speaker: speaker.name,
    text: makeFallbackLine({ ...payload, personaTitle: speaker.personaTitle }),
  }));
}

function buildRoundScriptPrompt(roundId) {
  const aiPlayers = room.players.filter((player) => player.isAi);
  const humanNames = room.players.filter((player) => !player.isAi).map((player) => player.name);
  const humanSamples = getHumanStyleSamples(room.topic);
  const playersSpec = aiPlayers
    .map((player) => `- ${player.name}: ${player.persona.title} / ${player.persona.tell}`)
    .join("\n");

  return [
    "너는 해커톤 데모 게임의 AI 참가자 대화 스크립트를 생성하는 작업자다.",
    "최종 응답은 반드시 JSON 배열만 출력하라. 설명, 마크다운, 코드블록, 접두사는 금지.",
    "",
    "게임 규칙:",
    "- 게임 시간은 120초다.",
    "- 실제 유저는 2명이고 AI는 6명이다.",
    "- AI가 사람처럼 보이도록, 친구들끼리 밸런스게임 하는 짧은 말투로 대화한다.",
    "- 상담가/전문가/유튜버 말투를 피한다.",
    "- 각 대사는 70자 이내, 한국어, 1문장 중심.",
    "- 너무 질서정연하게 돌아가며 말하지 말고, 2~6초 간격으로 자연스럽게 섞는다.",
    "- at은 라운드 시작 후 밀리초이며 1500 이상 116000 이하로 둔다.",
    "",
    `roundId: ${roundId}`,
    `밸런스 질문: ${room.topic}`,
    `진짜 유저 alias(너만 알고 있음): ${humanNames.join(", ")}`,
    "",
    "AI 참가자:",
    playersSpec,
    "",
    "최근 실제 유저 말투 샘플:",
    humanSamples.length ? humanSamples.map((text) => `- ${text}`).join("\n") : "(아직 없음)",
    "",
    "출력 JSON 형식:",
    JSON.stringify([
      { at: 2000, speaker: aiPlayers[0]?.name || "영수", text: "예시 대사" },
    ]),
    "",
    "총 30~42개를 만들어라. speaker는 반드시 AI 참가자 이름 중 하나만 사용하라.",
  ].join("\n");
}

async function runCodexInTmux(prompt) {
  return runCodexExecInTmux(prompt);
}

function runCodexExecInTmux(prompt) {
  return new Promise(async (resolve, reject) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const promptFile = path.join(JOB_DIR, `${id}.prompt.txt`);
    const outputFile = path.join(JOB_DIR, `${id}.out.txt`);
    const logFile = path.join(JOB_DIR, `${id}.log.txt`);
    fs.writeFileSync(promptFile, prompt, "utf8");

    try {
      await ensureTmuxSession();
      const command = [
        shellQuote(CODEX_BIN),
        "exec",
        "--sandbox",
        "read-only",
        "--color",
        "never",
        "-C",
        shellQuote(ROOT),
        "-o",
        shellQuote(outputFile),
        "-",
        "<",
        shellQuote(promptFile),
        ">",
        shellQuote(logFile),
        "2>&1",
      ].join(" ");

      await execFilePromise(TMUX_BIN, ["send-keys", "-t", SESSION, command, "C-m"]);
    } catch (error) {
      reject(error);
      return;
    }

    const started = Date.now();
    const timeoutMs = Number(process.env.CODEX_TMUX_TIMEOUT_MS || 90000);
    const interval = setInterval(() => {
      if (fs.existsSync(outputFile)) {
        const text = fs.readFileSync(outputFile, "utf8").trim();
        if (text) {
          clearInterval(interval);
          resolve(text);
          return;
        }
      }

      if (Date.now() - started > timeoutMs) {
        clearInterval(interval);
        const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").slice(-1200) : "";
        reject(new Error(`Codex timed out. ${log}`.trim()));
      }
    }, 500);
  });
}

function enqueueCodexJob(job) {
  const run = codexQueue.then(job, job);
  codexQueue = run.catch(() => undefined);
  return run;
}

async function ensureTmuxSession() {
  const hasSession = await execFilePromise(TMUX_BIN, ["has-session", "-t", SESSION]).then(
    () => true,
    () => false,
  );

  if (!hasSession) {
    await execFilePromise(TMUX_BIN, ["new-session", "-d", "-s", SESSION, "-c", ROOT]);
  }
}

async function bridgeStatus() {
  const tmux = await execFilePromise("which", [TMUX_BIN]).then(() => true, () => false);
  const codex = await execFilePromise("which", [CODEX_BIN]).then(() => true, () => false);
  const session = await execFilePromise(TMUX_BIN, ["has-session", "-t", SESSION]).then(
    () => true,
    () => false,
  );

  return {
    ok: tmux && codex,
    tmux,
    codex,
    session,
    sessionName: SESSION,
    room: {
      phase: room.phase,
      onlineCount: [...clients.values()].filter((client) => client.name).length,
      participantCount: room.participants.length,
      timerEndsAt: room.timerEndsAt,
    },
    db: {
      path: DB_PATH,
      aiScripts: db.prepare("SELECT COUNT(*) AS count FROM ai_scripts").get().count,
      personaScriptSets: db.prepare("SELECT COUNT(*) AS count FROM ai_persona_script_sets").get().count,
      baselineTargetPersonaScriptSets: PERSONAS.length * QUESTIONS.length * PREBUILT_READY_SET_COUNT,
      fullTargetPersonaScriptSets: PERSONAS.length * QUESTIONS.length * PREBUILT_FULL_SET_COUNT,
      baselineCompletePersonaTopicPairs: db.prepare(`
        SELECT COUNT(*) AS count FROM (
          SELECT topic, persona_title
          FROM ai_persona_script_sets
          GROUP BY topic, persona_title
          HAVING COUNT(DISTINCT set_index) >= ?
        )
      `).get(PREBUILT_READY_SET_COUNT).count,
      fullCompletePersonaTopicPairs: db.prepare(`
        SELECT COUNT(*) AS count FROM (
          SELECT topic, persona_title
          FROM ai_persona_script_sets
          GROUP BY topic, persona_title
          HAVING COUNT(DISTINCT set_index) >= ?
        )
      `).get(PREBUILT_FULL_SET_COUNT).count,
      playablePrebuiltTopics: db.prepare(`
        SELECT COUNT(*) AS count FROM (
          SELECT topic
          FROM (
            SELECT topic, persona_title
            FROM ai_persona_script_sets
            GROUP BY topic, persona_title
            HAVING COUNT(DISTINCT set_index) >= ?
          )
          GROUP BY topic
          HAVING COUNT(*) >= ?
        )
      `).get(PREBUILT_READY_SET_COUNT, AI_COUNT).count,
      targetPersonaTopicPairs: PERSONAS.length * QUESTIONS.length,
      humanUtterances: db.prepare("SELECT COUNT(*) AS count FROM human_utterances").get().count,
    },
  };
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requested = resolveStaticPath(url.pathname);
  const filePath = path.normalize(path.join(ROOT, requested));

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(data);
  });
}

function resolveStaticPath(pathname) {
  if (pathname === "/" || pathname === "/admin") return "/index.html";
  if (pathname === "/slide" || pathname === "/slide/") return "/slides/index.html";
  if (pathname.startsWith("/slide/")) {
    const tail = decodeURIComponent(pathname.slice("/slide".length));
    return path.posix.join("/slides", tail);
  }
  return decodeURIComponent(pathname);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON."));
      }
    });
  });
}

function normalizeCodexLine(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/^(다음 발언|발언|응답)\s*[:：]\s*/i, "")
    .slice(0, 140)
    .trim();
}

function makeFallbackLine(payload) {
  const persona = payload.personaTitle || "참가자";
  const lines = {
    "과몰입 친구": "아 이건 좀 어렵다. 머리로는 괜찮다인데 막상 상상하면 서운할 듯.",
    "쿨한 척하는 친구": "괜찮지 않나 싶다가도, 막상 내 일이면 계속 신경 쓰일 것 같긴 해.",
    "현실주의 친구": "상황 따라 다르긴 한데, 미리 말 안 하면 그건 좀 선 넘는 것 같아.",
  };
  return lines[persona] || "나는 괜찮다고 말은 할 것 같은데, 표정에서 바로 티 날 것 같아.";
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function execFilePromise(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, {
      cwd: ROOT,
      env: process.env,
      timeout: options.timeout || 0,
      maxBuffer: options.maxBuffer || 1024 * 1024 * 8,
    }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(stderr || error.message));
        return;
      }
      resolve(stdout);
    });

    if (options.input !== undefined) {
      child.stdin.end(options.input);
    }
  });
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}
