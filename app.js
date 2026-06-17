const state = {
  phase: "setup",
  topic: "",
  players: [],
  participants: [],
  onlineUsers: [],
  leaderboard: [],
  readyCount: 0,
  readyNeeded: 0,
  selectedVotes: [],
  canChat: false,
  canVote: false,
  isAdmin: false,
  myReady: false,
  myId: "",
  myName: "",
  myAlias: "",
  socket: null,
  connected: false,
  editingName: false,
  pendingStart: null,
  composingMessage: false,
  pendingMessageClear: false,
  composingLobbyMessage: false,
  pendingLobbyMessageClear: false,
  lastSendAt: 0,
  lastLobbySendAt: 0,
  secondsLeft: 240,
  timerId: null,
  timerEndsAt: null,
  aiTimers: [],
  roundId: 0,
  messages: [],
  lobbyMessages: [],
  voteEntries: [],
  scoreEvents: [],
};

const personas = [
  {
    title: "단답 회피형",
    tell: "짧게 말하고 깊게 들어가려 하면 말을 돌립니다.",
    patterns: ["음 글쎄", "난 별로", "모르겠음"],
    examples: ["난 안 할래. 굳이 그런 상황을 만들 필요가 있나 싶음."],
  },
  {
    title: "장문 과몰입러",
    tell: "상황을 머릿속으로 길게 상상하고 감정이 먼저 올라옵니다.",
    patterns: ["상상해봤는데", "그 순간", "하루 종일"],
    examples: ["상상해봤는데 난 하루 종일 폰만 볼 듯. 쿨한 척 절대 못 해."],
  },
  {
    title: "안정형 중재자",
    tell: "상대 입장도 보면서 너무 세게 몰아가지 않습니다.",
    patterns: ["서로", "미리 말하면", "조율"],
    examples: ["미리 얘기하고 둘 다 괜찮으면 가능은 한데, 숨기면 바로 문제지."],
  },
  {
    title: "불안형 확인러",
    tell: "괜찮다고 하면서도 확인받고 싶어 하는 티가 납니다.",
    patterns: ["진짜 괜찮은지", "나만", "계속 신경"],
    examples: ["괜찮다곤 할 텐데, 진짜 나만 신경 쓰는 건지 계속 확인할 것 같아."],
  },
  {
    title: "회피형 쿨러",
    tell: "감정 얘기를 피하고 독립적인 척합니다.",
    patterns: ["알아서 해", "상관없어", "근데"],
    examples: ["알아서 하라 할 듯. 근데 나도 그날은 약속 잡고 나갈 것 같아."],
  },
  {
    title: "팩폭러",
    tell: "돌려 말하지 않고 선 넘는지 아닌지 바로 자릅니다.",
    patterns: ["그건 선 넘지", "솔직히", "말이 안 됨"],
    examples: ["솔직히 단둘이 1박은 말이 안 됨. 친구면 셋이 가면 되잖아."],
  },
  {
    title: "우유부단러",
    tell: "양쪽 다 이해된다고 하다가 결론을 자주 바꿉니다.",
    patterns: ["근데 또", "아닌가", "애매해"],
    examples: ["처음엔 안 된다인데, 또 엄청 오래된 친구라면 애매하긴 해."],
  },
  {
    title: "질투 인정러",
    tell: "질투가 난다는 걸 숨기지 않습니다.",
    patterns: ["질투남", "부러운데", "삐질 듯"],
    examples: ["난 질투남. 허락은 해도 갔다 오면 괜히 삐질 듯."],
  },
  {
    title: "쿨한 척 실패러",
    tell: "쿨한 척 시작하지만 금방 속마음이 나옵니다.",
    patterns: ["괜찮지", "근데 막상", "잠 못 잠"],
    examples: ["괜찮지 않나 했는데, 막상 내 애인이면 그날 잠 못 잘 듯."],
  },
  {
    title: "경험담러",
    tell: "자기 주변 사례나 예전 일을 끌고 와서 말합니다.",
    patterns: ["내 친구가", "전에", "봤는데"],
    examples: ["전에 비슷한 거 봤는데 결국 한 명이 계속 신경 쓰더라. 난 반대."],
  },
  {
    title: "질문폭격러",
    tell: "바로 답하지 않고 조건을 계속 묻습니다.",
    patterns: ["누구랑?", "얼마나 친한데?", "왜 굳이?"],
    examples: ["얼마나 친한데? 숙소는 따로야? 이런 거부터 알아야 답할 듯."],
  },
  {
    title: "밈드립러",
    tell: "진지한 순간에도 드립과 밈으로 분위기를 흐립니다.",
    patterns: ["어림없지", "레전드", "그건 좀"],
    examples: ["단둘이 1박? 어림없지. 내 멘탈 바로 로그아웃함."],
  },
  {
    title: "눈치형",
    tell: "본인 의견보다 상대 기분과 분위기를 먼저 살핍니다.",
    patterns: ["상대가 싫다면", "분위기", "눈치"],
    examples: ["내가 괜찮아도 상대가 싫어하면 안 하는 게 맞는 것 같아."],
  },
  {
    title: "감성파",
    tell: "논리보다 서운함, 외로움 같은 감정 단어를 많이 씁니다.",
    patterns: ["서운해", "마음이", "속상"],
    examples: ["허락하고 말고보다 그냥 그 상황 자체가 좀 서운할 것 같아."],
  },
  {
    title: "논리파",
    tell: "감정보다 조건과 기준을 따지지만 너무 딱딱하진 않습니다.",
    patterns: ["조건은", "기준", "같은 상황"],
    examples: ["나도 이성 친구랑 똑같이 가도 괜찮다면 인정. 아니면 안 됨."],
  },
  {
    title: "농담 회피러",
    tell: "불편한 대목이 나오면 농담으로 빠져나갑니다.",
    patterns: ["하하", "모른 척", "웃기긴 한데"],
    examples: ["하하 난 그날 지도 앱으로 위치 찍고 있을 듯. 농담 반 진담 반."],
  },
  {
    title: "현실주의자",
    tell: "사람 마음은 생각보다 안 쿨하다고 보는 쪽입니다.",
    patterns: ["현실적으로", "막상", "쉽지 않음"],
    examples: ["현실적으로 쿨하게 넘기기 쉽지 않음. 난 안 된다고 할래."],
  },
  {
    title: "이상주의자",
    tell: "믿음과 자유를 중요하게 보려 하지만 가끔 흔들립니다.",
    patterns: ["믿으면", "자유", "그래도"],
    examples: ["믿으면 보내줄 수 있어야 한다고 생각은 해. 근데 쉽진 않겠다."],
  },
  {
    title: "선긋기러",
    tell: "친구여도 연애 중 지켜야 할 선이 있다고 봅니다.",
    patterns: ["선", "여기까지", "연애 중이면"],
    examples: ["연애 중이면 선이 있지. 단둘이 1박은 그 선 밖이라고 봐."],
  },
  {
    title: "상대입장러",
    tell: "내가 당하는 쪽보다 상대가 느낄 감정을 먼저 생각합니다.",
    patterns: ["반대로", "상대 입장", "내가 하면"],
    examples: ["반대로 내가 가도 상대가 웃으면서 보내줄 수 있나? 그게 기준일 듯."],
  },
  {
    title: "친구편러",
    tell: "연애보다 오래된 친구 관계도 존중해야 한다고 봅니다.",
    patterns: ["친구잖아", "오래된", "무조건 막는 건"],
    examples: ["진짜 오래된 친구면 무조건 막는 것도 이상해. 대신 설명은 필요하지."],
  },
  {
    title: "애인편러",
    tell: "연애 중이면 애인이 불편하지 않게 하는 게 우선이라고 봅니다.",
    patterns: ["애인이 싫다는데", "우선", "굳이"],
    examples: ["애인이 싫다는데 굳이 가야 하나? 난 그게 더 이상함."],
  },
  {
    title: "극단선택러",
    tell: "중간이 없고 선택을 세게 밀어붙입니다.",
    patterns: ["무조건", "절대", "끝"],
    examples: ["난 무조건 안 됨. 이건 설명 들어도 마음 안 바뀔 것 같아."],
  },
  {
    title: "조심형",
    tell: "세게 말하지 않고 단어를 고르며 조심스럽게 답합니다.",
    patterns: ["조금", "아마", "나는 좀"],
    examples: ["나는 조금 어려울 것 같아. 뭐라 하긴 싫은데 마음은 불편할 듯."],
  },
  {
    title: "ㅋㅋ남발러",
    tell: "민망하거나 불편할수록 웃음 표시를 많이 씁니다.",
    patterns: ["ㅋㅋ", "아니", "개웃긴데"],
    examples: ["아니 보내준다 해놓고 ㅋㅋ 나 혼자 새벽까지 상상할 듯 ㅋㅋ"],
  },
  {
    title: "무덤덤러",
    tell: "감정 기복이 적고 무심하게 말합니다.",
    patterns: ["별생각 없음", "그럴 수도", "난 괜찮"],
    examples: ["난 별생각 없을 듯. 원래 그런 친구면 그냥 그런가 보다 함."],
  },
  {
    title: "긴장형",
    tell: "작은 상황도 크게 걱정하고 불안해합니다.",
    patterns: ["불안", "계속", "신경"],
    examples: ["난 불안해서 안 될 듯. 별일 없어도 계속 머릿속에 남을 것 같아."],
  },
  {
    title: "단호박러",
    tell: "짧고 확실하게 자기 기준을 말합니다.",
    patterns: ["안 됨", "끝", "내 기준"],
    examples: ["내 기준엔 안 됨. 친구여도 단둘이 1박은 너무 갔다."],
  },
  {
    title: "반전러",
    tell: "처음엔 한쪽처럼 말하다가 마지막에 반대로 꺾습니다.",
    patterns: ["처음엔", "근데", "결국"],
    examples: ["처음엔 허락한다고 생각했는데, 말하다 보니 나 안 될 것 같아."],
  },
  {
    title: "썸고수척",
    tell: "자기가 연애를 잘 아는 척하지만 허술합니다.",
    patterns: ["원래", "연애는", "타이밍"],
    examples: ["연애는 이런 데서 티 난다니까. 굳이 불안한 판을 만들면 안 됨."],
  },
  {
    title: "연애초보",
    tell: "확신 없이 주변 반응을 보고 따라가려 합니다.",
    patterns: ["잘 모르겠는데", "다들", "내가 이상한가"],
    examples: ["잘 모르겠는데 다들 싫다니까 나도 싫은 게 맞는 것 같아."],
  },
  {
    title: "관찰자",
    tell: "다른 사람들의 말투나 반응을 보고 자기 의견을 얹습니다.",
    patterns: ["지금 보니까", "다들", "반응이"],
    examples: ["지금 반응 보니까 허락해도 뒤끝 생기는 쪽이 더 현실적인 듯."],
  },
  {
    title: "분위기메이커",
    tell: "갈등이 세지면 가볍게 웃기며 분위기를 풀려고 합니다.",
    patterns: ["일단", "웃기다", "진정"],
    examples: ["일단 나는 안 보냄. 근데 보내면 단체방에 생중계 부탁할 듯."],
  },
  {
    title: "의심병러",
    tell: "별일 아니라는 말에도 숨은 의도를 의심합니다.",
    patterns: ["왜 굳이", "수상", "찝찝"],
    examples: ["왜 굳이 1박인지가 너무 찝찝함. 당일도 아니고 굳이?"],
  },
  {
    title: "평화주의자",
    tell: "싸움으로 번지는 걸 싫어해서 무난한 합의를 찾습니다.",
    patterns: ["싸우기 싫어서", "합의", "미리"],
    examples: ["싸우기 싫어서라도 미리 얘기하고 둘 다 납득되는 선을 찾을 듯."],
  },
  {
    title: "자존심형",
    tell: "상처받아도 티 안 내려 하지만 말에서 자존심이 보입니다.",
    patterns: ["상관없다", "나도", "알아서"],
    examples: ["가라 할 듯. 대신 나도 내 약속 알아서 잡을 거야."],
  },
  {
    title: "디테일집착러",
    tell: "장소, 숙소, 멤버 같은 세부 조건에 집착합니다.",
    patterns: ["숙소", "일정", "누구"],
    examples: ["숙소가 따로인지 일정이 뭔지 알아야 함. 그냥 1박은 정보가 너무 없음."],
  },
  {
    title: "감정숨김러",
    tell: "겉으로는 덤덤한데 말 끝에 삐짐이 묻어납니다.",
    patterns: ["괜찮아", "뭐", "알아서"],
    examples: ["괜찮아 뭐. 근데 갔다 와서 내가 좀 조용해도 이해해줘야 함."],
  },
  {
    title: "도덕교과서형",
    tell: "맞고 틀림보다 예의와 배려를 중시합니다.",
    patterns: ["예의", "배려", "먼저"],
    examples: ["허락보다 먼저 배려가 있어야지. 상대가 싫다는데 밀어붙이면 별로야."],
  },
  {
    title: "즉흥형",
    tell: "깊게 생각하기보다 그 순간 기분으로 답합니다.",
    patterns: ["지금은", "느낌상", "그냥"],
    examples: ["지금 느낌상 안 됨. 이유는 모르겠는데 그냥 속이 불편함."],
  },
  {
    title: "느린답장형",
    tell: "생각을 천천히 정리하고 한 박자 늦게 반응합니다.",
    patterns: ["생각해보니까", "음", "뒤늦게"],
    examples: ["생각해보니까 허락은 할 수 있는데, 나중에 혼자 곱씹을 듯."],
  },
  {
    title: "투머치공감러",
    tell: "모두의 입장을 이해한다고 하다가 자기 마음도 털어놓습니다.",
    patterns: ["둘 다 이해", "근데 나는", "마음은"],
    examples: ["둘 다 이해는 돼. 근데 내 마음은 솔직히 안 보내고 싶을 듯."],
  },
];

const openings = [
  "자, 바로 가보자. 선택만 하지 말고 이유까지 말해야 재밌습니다.",
  "이건 답 갈릴 것 같은데요? 너무 정답처럼 말하면 더 의심받습니다.",
  "한 명씩 골라봅시다. 허세 금지, 실제로 그 상황이면 어떨지로요.",
];

const responseBank = Object.fromEntries(personas.map((persona) => [persona.title, persona.examples]));

const humanStyleHints = [
  "진짜 유저입니다. 망설임, 농담, 자기 경험이 자연스럽게 섞였습니다.",
  "진짜 유저입니다. 앞뒤가 조금 흔들려도 실제 상황을 상상하며 말했습니다.",
  "진짜 유저입니다. 다른 사람 말에 바로 반응하거나 장난스럽게 받아쳤습니다.",
];

const $ = (selector) => document.querySelector(selector);

const setupView = $("#setupView");
const gameView = $("#gameView");
const resultView = $("#resultView");
const phasePill = $("#phasePill");
const scoreboardMini = $("#scoreboardMini");
const aiCount = $("#aiCount");
const aiCountValue = $("#aiCountValue");
const chatLog = $("#chatLog");
const topicSelect = $("#topicSelect");
const nameField = $("#nameField");
const nameInput = $("#nameInput");
const connectButton = $("#connectButton");
const editNameButton = $("#editNameButton");
const readyButton = $("#readyButton");
const socketStatus = $("#socketStatus");
const onlineList = $("#onlineList");
const lobbyStatus = $("#lobbyStatus");
const lobbyChatLog = $("#lobbyChatLog");
const lobbyMessageInput = $("#lobbyMessageInput");
const speakerSelect = $("#speakerSelect");
const messageInput = $("#messageInput");
const playersList = $("#playersList");
const voteOptions = $("#voteOptions");
const timerLabel = $("#timerLabel");

populateTopicSelect();
const queryName = new URLSearchParams(location.search).get("name");
const savedName = localStorage.getItem("balanceGameName") || "";
const sessionId = getSessionId();
const isAdminRoute = location.pathname.replace(/\/+$/, "") === "/admin";
nameInput.value = queryName || savedName || `유저${Math.floor(Math.random() * 900 + 100)}`;
setTimeout(() => connectSocket(Boolean(queryName || savedName)), 250);

aiCount.addEventListener("input", () => {
  aiCountValue.textContent = aiCount.value;
});

connectButton.addEventListener("click", connectSocket);
editNameButton.addEventListener("click", toggleNameEdit);
readyButton.addEventListener("click", readyForNextRound);

$("#setupForm").addEventListener("submit", (event) => {
  event.preventDefault();
  requestStartGame();
});

$("#sendMessage").addEventListener("click", sendHumanMessage);
$("#sendLobbyMessage").addEventListener("click", sendLobbyMessage);
messageInput.addEventListener("compositionstart", () => {
  state.composingMessage = true;
});
messageInput.addEventListener("compositionend", () => {
  state.composingMessage = false;
  if (state.pendingMessageClear) {
    state.pendingMessageClear = false;
    messageInput.value = "";
  }
});
messageInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;

  event.preventDefault();
  if (event.isComposing || event.keyCode === 229 || state.composingMessage) return;

  setTimeout(sendHumanMessage, 0);
});
lobbyMessageInput.addEventListener("compositionstart", () => {
  state.composingLobbyMessage = true;
});
lobbyMessageInput.addEventListener("compositionend", () => {
  state.composingLobbyMessage = false;
  if (state.pendingLobbyMessageClear) {
    state.pendingLobbyMessageClear = false;
    lobbyMessageInput.value = "";
  }
});
lobbyMessageInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;

  event.preventDefault();
  if (event.isComposing || event.keyCode === 229 || state.composingLobbyMessage) return;

  setTimeout(sendLobbyMessage, 0);
});
$("#revealButton").addEventListener("click", revealResults);
$("#restartButton").addEventListener("click", restart);
$("#toggleTimer").addEventListener("click", toggleTimer);
setInterval(updateTimer, 1000);

function requestStartGame() {
  if (!state.connected) {
    state.pendingStart = { ready: true };
    connectSocket();
    return;
  }

  readyForNextRound();
}

function populateTopicSelect() {
  const questions = Array.isArray(window.BALANCE_QUESTIONS) && window.BALANCE_QUESTIONS.length
    ? window.BALANCE_QUESTIONS
    : ["내 애인이 이성 친구와 단둘이 1박 여행 가기: 허락한다 vs 안 한다"];

  topicSelect.innerHTML = questions
    .map((question) => `<option value="${escapeHtml(question)}">${escapeHtml(question)}</option>`)
    .join("");
}

function connectSocket(joinRoom = true) {
  const name = nameInput.value.trim();
  if (joinRoom && !name) {
    socketStatus.textContent = "이름을 입력해주세요.";
    return;
  }

  if (joinRoom) {
    localStorage.setItem("balanceGameName", name);
  }

  if (state.socket && state.socket.readyState === WebSocket.OPEN) {
    if (joinRoom) sendSocket("join", { name, sessionId, admin: isAdminRoute });
    state.editingName = false;
    if (state.pendingStart) {
      state.pendingStart = null;
      setTimeout(() => sendSocket("ready"), 250);
    }
    return;
  }

  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${location.host}/ws`);
  state.socket = socket;
  socketStatus.textContent = "연결 중...";

  socket.addEventListener("open", () => {
    state.connected = true;
    socketStatus.textContent = joinRoom ? "접속됨" : "대기실 상태 수신 중";
    if (joinRoom) sendSocket("join", { name, sessionId, admin: isAdminRoute });
    state.editingName = false;
    if (state.pendingStart) {
      state.pendingStart = null;
      setTimeout(() => sendSocket("ready"), 250);
    }
  });

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.type === "session" && message.sessionId) {
      localStorage.setItem("balanceGameSessionId", message.sessionId);
      return;
    }
    if (message.type === "kicked") {
      localStorage.removeItem("balanceGameName");
      localStorage.removeItem("balanceGameSessionId");
      location.replace("/");
      return;
    }
    if (message.type === "state") {
      renderRoomState(message);
    }
  });

  socket.addEventListener("close", () => {
    state.connected = false;
    socketStatus.textContent = "연결 끊김. 다시 접속해주세요.";
  });

  socket.addEventListener("error", () => {
    socketStatus.textContent = "소켓 연결 오류";
  });
}

function toggleNameEdit() {
  if (!state.myName) return;

  if (!state.editingName) {
    state.editingName = true;
    nameInput.disabled = false;
    nameInput.value = state.myName;
    nameInput.focus();
    updateConnectionControls();
    return;
  }

  connectSocket(true);
}

function getSessionId() {
  const saved = localStorage.getItem("balanceGameSessionId");
  if (saved) return saved;
  const generated = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  localStorage.setItem("balanceGameSessionId", generated);
  return generated;
}

function sendSocket(type, payload = {}) {
  if (!state.socket || state.socket.readyState !== WebSocket.OPEN) return;
  state.socket.send(JSON.stringify({ type, ...payload }));
}

function renderRoomState(room) {
  state.phase = room.phase;
  state.topic = room.topic || "";
  state.players = room.players || [];
  state.participants = room.participants || [];
  state.messages = room.messages || [];
  state.lobbyMessages = room.lobbyMessages || [];
  state.voteEntries = room.voteEntries || [];
  state.scoreEvents = room.scoreEvents || [];
  state.onlineUsers = room.onlineUsers || [];
  state.leaderboard = room.leaderboard || [];
  state.readyCount = Number(room.readyCount || 0);
  state.readyNeeded = Number(room.readyNeeded || 0);
  state.canChat = Boolean(room.canChat);
  state.canVote = Boolean(room.canVote);
  state.isAdmin = Boolean(room.isAdmin);
  state.myReady = Boolean(room.myReady);
  state.myId = room.myId || "";
  state.myName = room.myName || "";
  state.myAlias = room.myAlias || "";
  state.selectedVotes = Array.isArray(room.selectedVotes) ? room.selectedVotes : [];
  state.timerEndsAt = room.timerEndsAt || null;

  renderScoreboardMini();
  updateLobby(room);

  if (room.phase === "waiting" || room.phase === "starting" || room.phase === "preparing") {
    phasePill.textContent = room.phase === "starting" ? "Starting" : room.phase === "preparing" ? "Preparing" : "Waiting";
    setupView.classList.remove("compact-lobby");
    setupView.classList.remove("hidden");
    gameView.classList.add("hidden");
    resultView.classList.add("hidden");
    return;
  }

  if (room.phase === "playing" || room.phase === "voting") {
    phasePill.textContent = room.phase === "voting" ? "Voting" : state.canChat ? "Playing" : "Watching";
    setupView.classList.remove("hidden");
    setupView.classList.add("compact-lobby");
    resultView.classList.add("hidden");
    gameView.classList.remove("hidden");
    $("#topicTitle").textContent = state.topic;
    renderPlayers();
    renderSpeakerOptions();
    renderVoteOptions();
    renderMessages();
    updateTimer();
    return;
  }

  if (room.phase === "result") {
    phasePill.textContent = "Reveal";
    setupView.classList.remove("hidden");
    setupView.classList.add("compact-lobby");
    gameView.classList.remove("hidden");
    resultView.classList.remove("hidden");
    $("#topicTitle").textContent = state.topic;
    $("#resultTitle").textContent = room.resultTitle || "결과 공개";
    renderPlayers();
    renderSpeakerOptions();
    renderVoteOptions();
    renderMessages();
    renderScoreSummary();
    renderResultGrid();
  }
}

function updateLobby(room) {
  const online = state.onlineUsers.length ? state.onlineUsers : [{ name: "아직 없음", score: 0, active: false }];
  onlineList.innerHTML = online
    .map((user) => {
      const kickable = state.isAdmin && user.id && user.id !== state.myId;
      return `
        <span>
          ${escapeHtml(user.name)} · ${Number(user.score || 0)}점${user.active ? " · 게임중" : ` · ${user.ready ? "레디" : "대기중"}`}${user.admin ? " · Admin" : ""}
          ${kickable ? `<button class="kick-button" type="button" data-client-id="${escapeHtml(user.id)}">Kick</button>` : ""}
        </span>
      `;
    })
    .join("");
  onlineList.querySelectorAll(".kick-button").forEach((button) => {
    button.addEventListener("click", () => {
      sendSocket("kick", { clientId: button.dataset.clientId });
    });
  });
  renderLobbyMessages();
  updateConnectionControls();
  if (state.myName) {
    socketStatus.textContent = `${state.myName} 접속됨`;
  }
  readyButton.disabled = state.isAdmin || !state.connected || !state.myName || !["waiting", "result"].includes(room.phase) || state.myReady;
  readyButton.textContent = state.isAdmin ? "운영 모드" : state.myReady ? "레디 완료" : "레디";
  lobbyStatus.textContent =
    room.phase === "playing"
      ? `진행 중인 게임 관전 중: ${room.topic}`
      : room.phase === "voting"
        ? "투표가 진행 중입니다."
      : room.phase === "result"
        ? `${state.readyCount}/${state.readyNeeded}명 레디 · 결과를 보며 대화하다가 전원 레디하면 다음 게임이 시작됩니다.`
      : room.phase === "starting"
        ? getStartingCountdownText()
      : room.phase === "preparing"
        ? `오늘의 밸런스: ${state.topic || "주제 준비 중"} · AI 참가자들이 2분치 대화를 준비 중입니다.`
      : state.isAdmin
        ? `${state.readyCount}/${state.readyNeeded}명 레디 · 운영자는 시작 인원에서 제외됩니다.`
        : `${state.readyCount}/${state.readyNeeded}명 레디 · 최소 2명, 전원 레디 시 시작`;
}

function renderScoreboardMini() {
  const ranked = (state.leaderboard.length ? state.leaderboard : state.onlineUsers)
    .filter((user) => !user.admin)
    .map((user) => ({
      name: user.name || "익명",
      score: Number(user.score || 0),
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "ko"))
    .slice(0, 5);

  if (!ranked.length) {
    scoreboardMini.innerHTML = `<span class="scoreboard-title">TOP 5</span><span class="scoreboard-empty">대기 중</span>`;
    return;
  }

  scoreboardMini.innerHTML = `
    <span class="scoreboard-title">TOP 5</span>
    ${ranked
      .map(
        (user, index) => `
          <span class="scoreboard-rank">
            <b>${index + 1}</b>
            ${escapeHtml(user.name)}
            <strong>${user.score}점</strong>
          </span>
        `,
      )
      .join("")}
  `;
}

function updateConnectionControls() {
  const joined = Boolean(state.myName);
  nameField.classList.toggle("hidden", joined && !state.editingName);
  connectButton.classList.toggle("hidden", joined && !state.editingName);
  editNameButton.classList.toggle("hidden", !joined);
  connectButton.textContent = joined && state.editingName ? "저장" : "접속";
  editNameButton.textContent = state.editingName ? "취소" : "닉네임 변경";
  nameInput.disabled = joined && !state.editingName;
}

function readyForNextRound() {
  if (!state.connected || !state.myName) {
    state.pendingStart = { ready: true };
    connectSocket();
    return;
  }

  sendSocket("ready");
}

function renderMessages() {
  chatLog.innerHTML = "";
  state.messages.forEach((message) => {
    const node = document.createElement("article");
    node.className = `message ${message.isAi ? "ai-suspect" : ""} ${message.isSystem ? "system-message" : ""}`;
    node.innerHTML = `
      <strong>${escapeHtml(message.speaker)}</strong>
      <p>${escapeHtml(message.text)}</p>
    `;
    chatLog.appendChild(node);
  });
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderResultGrid() {
  $("#resultGrid").innerHTML = state.players
    .map(
      (player) => {
        const voters = state.voteEntries
          .filter((entry) => entry.alias === player.name)
          .map((entry) => entry.voter);
        const earnedPoints = Number(player.earnedPoints || 0);
        const reasons = Array.isArray(player.scoreReasons) ? player.scoreReasons : [];
        const highlight = earnedPoints > 0 ? " score-highlight" : "";

        return `
        <article class="${highlight}">
          <span class="identity">${escapeHtml(player.identity || "Player")}</span>
          <h3>${escapeHtml(player.name)}</h3>
          ${earnedPoints > 0 ? `<div class="score-badge">+${earnedPoints}점</div>` : ""}
          ${reasons.length ? `<div class="score-reasons">${reasons.map((reason) => `<p>${escapeHtml(reason)}</p>`).join("")}</div>` : ""}
          <div class="quote-list">${escapeHtml(player.description || "").replace(/\n/g, "<br />")}</div>
          <div class="voter-list">
            <strong>투표자 · ${Number(player.voteCount || voters.length)}표</strong>
            <p>${voters.length ? voters.map(escapeHtml).join(", ") : "없음"}</p>
          </div>
        </article>
      `;
      },
    )
    .join("");
}

function renderScoreSummary() {
  const summary = $("#scoreSummary");
  if (!state.scoreEvents.length) {
    summary.innerHTML = `<span>이번 투표 득점자는 없습니다.</span>`;
    return;
  }

  summary.innerHTML = state.scoreEvents
    .map((event) => `
      <span>
        <strong>${escapeHtml(event.name)}${event.alias ? `(${escapeHtml(event.alias)})` : ""}</strong>
        +${Number(event.points || 0)}점 · ${escapeHtml(event.reason || "")}
      </span>
    `)
    .join("");
}

function renderPlayers() {
  const participants = state.participants.length ? state.participants : [];
  playersList.innerHTML = participants
    .map(
      (participant) => `
        <div class="player-row">
          <span>${escapeHtml(participant.name)}</span>
          <span class="tag">${Number(participant.score || 0)}점</span>
        </div>
      `,
    )
    .join("");
}

function renderSpeakerOptions() {
  speakerSelect.innerHTML = state.canChat
    ? `<option value="${escapeHtml(state.myAlias)}">${escapeHtml(state.myAlias)}</option>`
    : `<option value="">관전 중</option>`;
  speakerSelect.disabled = !state.canChat;
  messageInput.disabled = !state.canChat;
  $("#sendMessage").disabled = !state.canChat;
}

function renderVoteOptions() {
  const voting = state.phase === "voting" && state.canVote;
  const selectedVotes = new Set(state.selectedVotes || []);
  voteOptions.innerHTML = state.players
    .map(
      (player) => `
        <button class="vote-option" type="button" data-name="${escapeHtml(player.name)}" ${voting ? "" : "disabled"}>
          <span>${escapeHtml(player.name)}</span>
          <span class="tag">${selectedVotes.has(player.name) ? "선택됨" : "사람 같음"}</span>
        </button>
      `,
    )
    .join("");

  voteOptions.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      const name = button.dataset.name;
      const selected = new Set(state.selectedVotes || []);
      if (selected.has(name)) {
        selected.delete(name);
      } else {
        if (selected.size >= 2) return;
        selected.add(name);
      }
      state.selectedVotes = [...selected];
      sendSocket("vote", { names: state.selectedVotes });
      renderVoteOptions();
    });
  });

  state.selectedVotes.forEach((name) => {
    const selected = voteOptions.querySelector(`[data-name="${CSS.escape(name)}"]`);
    if (selected) selected.classList.add("selected");
  });

  $("#revealButton").disabled = true;
  $("#revealButton").textContent = voting ? `${state.selectedVotes.length}/2 선택` : state.phase === "playing" ? "대화 중" : "정체 공개";
  $("#voteHint").textContent = voting
    ? "10초 안에 진짜 사람 같은 이름을 최대 2명까지 선택하세요. 게임 참여자는 투표할 수 없습니다."
    : state.phase === "voting"
      ? "이번 라운드에 대화한 사람은 투표할 수 없습니다."
      : state.phase === "result"
        ? "투표 결과가 유지됩니다. 결과를 보며 전체 채팅으로 대화할 수 있습니다."
        : "투표 시간이 되면 사람 같은 이름을 선택하세요.";
}

function sendHumanMessage() {
  if (state.composingMessage) return;
  if (Date.now() - state.lastSendAt < 250) return;

  const text = messageInput.value.trim();
  if (!text || !state.canChat) return;

  state.lastSendAt = Date.now();
  sendSocket("chat", { text });
  if (state.composingMessage) {
    state.pendingMessageClear = true;
  } else {
    messageInput.value = "";
  }
}

function sendLobbyMessage() {
  if (state.composingLobbyMessage) return;
  if (Date.now() - state.lastLobbySendAt < 250) return;

  const text = lobbyMessageInput.value.trim();
  if (!text) return;

  state.lastLobbySendAt = Date.now();
  sendSocket("lobby_chat", { text });
  if (state.composingLobbyMessage) {
    state.pendingLobbyMessageClear = true;
  } else {
    lobbyMessageInput.value = "";
  }
}

function renderLobbyMessages() {
  lobbyChatLog.innerHTML = state.lobbyMessages
    .map((message) => `<p><strong>${escapeHtml(message.speaker)}</strong> ${escapeHtml(message.text)}</p>`)
    .join("");
  lobbyChatLog.scrollTop = lobbyChatLog.scrollHeight;
}

function scheduleAiBurst(options = {}) {
  const delay = options.initialDelay || randomInt(900, 2600);
  scheduleAiTimer(() => {}, delay);
}

function addSingleAiMessage() {
  const aiPlayers = state.players.filter((player) => player.isAi);
  addAiMessage(aiPlayers[Math.floor(Math.random() * aiPlayers.length)]);
}

function addAiMessage(player) {
  requestCodexLine(player)
    .then((text) => {
      addMessage({
        speaker: player.name,
        text,
        isAi: true,
      });
    })
    .catch(() => {
      addMessage({
        speaker: player.name,
        text: makeLocalAiLine(player),
        isAi: true,
      });
    });
}

function addSystemMessage(text) {
  addMessage({ speaker: "게임 진행자", text, isAi: false });
}

function addMessage(message) {
  state.messages.push(message);
  const node = document.createElement("article");
  node.className = `message ${message.isAi ? "ai-suspect" : ""}`;
  node.dataset.messageId = message.id || "";
  node.innerHTML = `
    <strong>${escapeHtml(message.speaker)}</strong>
    <p>${escapeHtml(message.text)}</p>
  `;
  chatLog.appendChild(node);
  chatLog.scrollTop = chatLog.scrollHeight;
}

async function requestCodexLine(player) {
  const response = await fetch("/api/ai-line", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: state.topic,
      speaker: player.name,
      personaTitle: player.persona.title,
      personaTell: player.persona.tell,
      players: state.players.map(({ name, isAi }) => ({ name, isAi })),
      messages: state.messages
        .map(({ speaker, text, isAi }) => ({ speaker, text, isAi })),
    }),
  });

  if (!response.ok) throw new Error("AI bridge request failed.");
  const data = await response.json();
  return data.text || makeLocalAiLine(player);
}

async function requestCodexLines(players) {
  const response = await fetch("/api/ai-lines", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: state.topic,
      speakers: players.map((player) => ({
        name: player.name,
        personaTitle: player.persona.title,
        personaTell: player.persona.tell,
      })),
      players: state.players.map(({ name, isAi }) => ({ name, isAi })),
      messages: state.messages.map(({ speaker, text, isAi }) => ({ speaker, text, isAi })),
    }),
  });

  if (!response.ok) throw new Error("AI bridge batch request failed.");
  const data = await response.json();
  if (!Array.isArray(data.lines)) throw new Error("AI bridge batch response was invalid.");
  return data.lines;
}

function makeLocalAiLine(player) {
  const bank = responseBank[player.persona.title] || ["나는 괜찮다곤 할 텐데, 막상 그날 되면 좀 신경 쓰일 듯."];
  const previousText = state.messages.at(-1)?.text || state.topic;
  const seed = previousText.length + state.messages.length + player.name.length;
  return bank[seed % bank.length];
}

function revealResults() {
  sendSocket("reveal");
}

function toggleTimer() {
  updateTimer();
}

function updateTimer() {
  if (state.timerEndsAt) {
    state.secondsLeft = Math.max(0, Math.ceil((state.timerEndsAt - Date.now()) / 1000));
  }
  if (state.phase === "starting") {
    lobbyStatus.textContent = getStartingCountdownText();
  }
  const minutes = String(Math.floor(state.secondsLeft / 60)).padStart(2, "0");
  const seconds = String(state.secondsLeft % 60).padStart(2, "0");
  timerLabel.textContent = `${minutes}:${seconds}`;
}

function getStartingCountdownText() {
  const secondsLeft = state.timerEndsAt ? Math.max(0, Math.ceil((state.timerEndsAt - Date.now()) / 1000)) : 5;
  return `전원 레디 완료 · ${secondsLeft}초 후 게임이 시작됩니다.`;
}

function restart() {
  sendSocket("reset");
}

function shuffle(items) {
  return items
    .map((value) => ({ value, sort: Math.random() }))
    .sort((a, b) => a.sort - b.sort)
    .map(({ value }) => value);
}

function scheduleAiTimer(callback, delay) {
  const timer = setTimeout(() => {
    state.aiTimers = state.aiTimers.filter((item) => item !== timer);
    callback();
  }, delay);
  state.aiTimers.push(timer);
}

function clearAiTimers() {
  state.aiTimers.forEach((timer) => clearTimeout(timer));
  state.aiTimers = [];
}

function getAiDisplayDelay(index, options = {}) {
  const spread = options.spread || 7800;
  const base = options.firstMessageDelay || randomInt(800, 2600);
  return base + index * randomInt(2400, Math.max(2600, spread));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
