# 런치톤 프로젝트 인수인계 메모

작성 시점: 2026-06-17  
현재 작업 폴더: `/Users/jin/Documents/런치톤`

이 문서는 현재 폴더를 다른 컴퓨터로 그대로 옮긴 뒤 이어서 개발/실행하기 위한 메모입니다.

## 프로젝트 개요

사내 AI 해커톤용 게임 MVP입니다.

게임 컨셉:
- 대부분의 채팅 참가자는 AI입니다.
- 실제 사람은 2명만 게임 채팅에 참여합니다.
- 대기자/관전자는 대화를 보고 누가 진짜 사람인지 맞힙니다.
- 사람은 AI처럼 덜 티 나게 말하고, AI는 사람처럼 자연스럽게 말하는 것이 핵심 재미입니다.

## 주요 파일

- `server.js`: Node 백엔드 서버, WebSocket, 게임 상태, SQLite, AI 대사 로딩/스케줄링
- `app.js`: 프론트엔드 UI와 WebSocket 클라이언트
- `index.html`: 메인 게임 화면
- `styles.css`: 게임 UI 스타일
- `questions.js`: 밸런스게임 주제 200개
- `lunchthon.db`: SQLite DB
- `scripts/prebuild-ai-persona-scripts.js`: AI 페르소나 대사 세트 사전 생성 스크립트
- `slides/index.html`: 발표용 슬라이드
- `assets/`: 게임/슬라이드 이미지

## 실행 방법

```bash
cd /Users/jin/Documents/런치톤
node server.js
```

브라우저:

```text
http://localhost:5173
```

같은 네트워크에서 접속할 때는 서버 실행 로그에 출력되는 `LAN 접속 URL`을 사용합니다.

관리자 화면:

```text
http://localhost:5173/admin
```

발표 슬라이드:

```text
http://localhost:5173/slide
```

## 현재 게임 룰 요약

- 최소 일반 사용자 2명이 접속하고 전원 레디해야 시작합니다.
- 관리자 계정은 시작 인원에서 제외됩니다.
- 매 라운드 실제 사람은 2명입니다.
- AI는 6명 고정입니다.
- 게임 시작 전 5초 카운트다운이 있습니다.
- 라운드 시작 전 AI 스크립트를 준비합니다.
- 게임 채팅 시간은 2분입니다.
- 투표 시간은 10초입니다.
- 게임에 직접 참여한 사람 2명은 투표할 수 없습니다.
- 대기자/관전자는 최대 2명까지 투표할 수 있습니다.
- 진짜 사람 2명을 모두 맞히면 +3점입니다.
- 1명만 맞히면 +1점입니다.
- 게임 참여자는 자신이 가장 적게 투표받은 실제 유저인 경우 +2점을 받습니다.
- 투표 결과 화면은 대기실 전체 채팅 바로 아래 유지됩니다.
- 결과를 보며 대기실 전체 채팅으로 대화할 수 있습니다.
- 다음 게임은 결과 화면에서 다시 전원 레디해야 시작합니다.

## 최근 반영된 기능

- `/slide` 경로로 발표 슬라이드 제공
- 대기실 전체 채팅 추가
- 결과 화면에서 득점자 강조
- 투표 결과에서 후보별 투표자 표시
- 최대 2명 투표 가능
- 참여자는 투표 불가
- 상단에 누적 Top 5 리더보드 표시
- 주제 선택은 랜덤이 아니라 준비된 주제를 `questions.js` 순서대로 순차 진행
- AI 첫 발화는 게임 시작 후 5~15초 사이에 시작
- AI별 대화 간격을 랜덤화
- AI의 두 번째 이후 발화 간격에 추가 5~10초를 더해 대화가 너무 앞에 몰리지 않게 조정

## AI 대사 사전 생성 상태

현재 목표는 모든 주제/페르소나 조합에 대해 5세트씩 만드는 것입니다.

현재 상태:

```text
페르소나: 42
주제: 200
기준 5세트 목표: 42000
기준 20세트 목표: 168000
현재 세트: 33545
5세트 기준 진행률: 79.87%
20세트 기준 진행률: 19.97%
완성 persona/topic pair (5세트): 6325/8400
완성 persona/topic pair (20세트): 128/8400
플레이 가능한 사전생성 주제: 152/200
```

진행률 확인:

```bash
node scripts/prebuild-ai-persona-scripts.js --stats
```

## AI 대사 생성 작업 상태

마지막 생성 작업은 멈춘 상태입니다.

마지막 에러:

```text
Error: database is locked
```

원인:
- 병렬 8개로 `lunchthon.db`에 쓰기 작업을 하다가 SQLite 락이 걸렸습니다.
- `tmux` 세션도 종료된 상태였습니다.

재개 권장 명령:

```bash
tmux new-session -d -s prebuild_remaining 'cd /Users/jin/Documents/런치톤 && PREBUILD_GENERATION_RETRIES=0 node scripts/prebuild-ai-persona-scripts.js --limit 8400 --target-sets 5 --concurrency 4 > .prebuild-remaining.log 2>&1'
```

진행 로그 확인:

```bash
tail -n 40 .prebuild-remaining.log
```

tmux 세션 확인:

```bash
tmux has-session -t prebuild_remaining
```

병렬 수 참고:
- `--concurrency 8`: 빠르지만 SQLite lock 발생 가능성이 높았습니다.
- `--concurrency 4`: 더 안전한 재개 값으로 추천합니다.
- `--concurrency 6`: 중간 타협안입니다.

## Codex 모델/생성 설정

`scripts/prebuild-ai-persona-scripts.js`는 기본적으로 다음 값을 사용합니다.

```text
PREBUILD_CODEX_MODEL=gpt-5.4-mini
PREBUILD_GENERATION_RETRIES=0
PREBUILD_TARGET_SETS=5
```

중복 문장 재생성 루프는 비용/시간 절약을 위해 기본 0회로 꺼져 있습니다.

Codex 병렬 실행 충돌을 줄이기 위해 생성 스크립트는 호출마다 임시 `CODEX_HOME`을 만들어 사용합니다.

## SQLite 이동 주의사항

현재 DB는 WAL 모드입니다.

폴더를 다른 컴퓨터로 옮길 때 아래 파일을 함께 옮기세요.

```text
lunchthon.db
lunchthon.db-wal
lunchthon.db-shm
```

가장 안전한 방법:
1. `node server.js`를 종료합니다.
2. AI 사전 생성 tmux 작업이 있다면 종료되었는지 확인합니다.
3. 폴더 전체를 복사합니다.

`lunchthon.db-wal`을 빼고 복사하면 최신 저장분 일부가 누락될 수 있습니다.

## 서버 상태 확인

서버가 떠 있으면:

```bash
curl -s http://localhost:5173/api/status
```

현재 응답 예시:

```json
{
  "ok": true,
  "room": {
    "phase": "waiting",
    "onlineCount": 0,
    "participantCount": 0
  },
  "db": {
    "personaScriptSets": 33545,
    "baselineTargetPersonaScriptSets": 42000,
    "baselineCompletePersonaTopicPairs": 6325,
    "playablePrebuiltTopics": 152
  }
}
```

## 현재 리더보드/세션 저장 방식

유저 점수와 세션 정보는 현재 서버 메모리의 `sessions` Map에 저장됩니다.

의미:
- 같은 서버 프로세스가 살아 있는 동안에는 새로고침/재접속 시 점수가 유지됩니다.
- 서버를 재시작하면 세션 리더보드는 초기화됩니다.
- 영구 리더보드가 필요하면 SQLite에 유저 점수 테이블을 추가해야 합니다.

## 배포 메모

현재 앱은 프론트/백엔드가 한 프로젝트에 있는 Node 서버 앱입니다.

Cloudflare Pages에 정적 사이트처럼 그대로 올리기는 어렵습니다.
이유:
- Node `http` 서버 사용
- WebSocket 직접 처리
- SQLite 파일 사용
- `child_process`/`codex exec` 사용 가능성

빠른 외부 공개 선택지:
- 현재 머신에서 `Cloudflare Tunnel`
- Railway/Fly.io/Render/VPS 같은 Node 서버 배포

## 다음 작업 후보

- AI 사전 생성 재개
- SQLite lock 방지를 위해 생성 스크립트 저장 재시도/대기 로직 추가
- 리더보드 SQLite 영구 저장
- README 최신 룰 기준으로 업데이트
- 실제 배포용 환경변수/프로세스 매니저 정리

