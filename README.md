# 🎤 친구들이랑 채팅 — 설치 & 배포 가이드

초등학생을 위한 음성+텍스트 채팅 앱이에요.
폰 브라우저에서 링크만 열면 바로 음성통화가 가능해요!

---

## 📁 폴더 구조

```
voice-chat/
├── server/
│   └── index.js        ← Node.js 서버 (방 관리 + 시그널링)
├── public/
│   ├── index.html      ← 채팅 화면
│   ├── css/style.css   ← 스타일
│   └── js/app.js       ← WebRTC + 채팅 로직
└── package.json
```

---

## 🚀 STEP 1: 로컬에서 실행하기

### 1-1. Node.js 설치
https://nodejs.org 에서 LTS 버전 다운로드 & 설치

### 1-2. 패키지 설치
```bash
cd voice-chat
npm install
```

### 1-3. 서버 시작
```bash
npm start
```
브라우저에서 http://localhost:3000 열기 ✅

> ⚠️ 로컬(localhost)에서는 같은 PC의 탭끼리만 테스트 가능해요.
> 친구들과 함께 쓰려면 STEP 2에서 배포해야 해요!

---

## ☁️ STEP 2: 무료 배포 (Railway)

Railway는 Node.js 서버를 무료로 배포할 수 있어요.

### 2-1. GitHub에 코드 올리기
```bash
git init
git add .
git commit -m "첫 커밋"
# GitHub에서 새 저장소 만들고:
git remote add origin https://github.com/내아이디/voice-chat.git
git push -u origin main
```

### 2-2. Railway 배포
1. https://railway.app 접속 → GitHub 로그인
2. "New Project" → "Deploy from GitHub repo"
3. 방금 만든 저장소 선택
4. 자동 배포 완료! 🎉
5. "Settings" → "Domains" → 도메인 생성

### 2-3. 완성된 링크 예시
```
https://voice-chat-xxx.railway.app
```
이 링크를 친구들에게 공유하면 돼요! 📱

---

## 📱 사용 방법

1. **방장(선생님/방 만드는 사람)**
   - 이름, 이모지 선택
   - "방 만들기" 클릭
   - 화면에 보이는 **방 코드** (예: `ABC-1234`) 를 친구들에게 알려주기

2. **친구들**
   - 같은 링크 접속
   - 이름, 이모지 선택
   - 방 코드 입력 → "입장"
   - 마이크 허용 누르면 바로 음성 연결! ✅

---

## 🎮 기능 설명

| 버튼 | 기능 |
|------|------|
| 🎤   | 마이크 켜기/끄기 |
| 🔊   | 스피커 켜기/끄기 |
| 🚪   | 방 나가기 |
| 📋   | 방 코드 복사 |
| ☰    | 참여자 목록 열기 (모바일) |

---

## 🔧 동작 원리

```
[폰 A]                [서버]               [폰 B]
  │── join-room ────────▶│                   │
  │                      │◀── join-room ─────│
  │◀── user-joined ──────│                   │
  │                      │── user-joined ───▶│
  │                                           │
  │──────── WebRTC 직접 연결 (P2P) ──────────│
  │         (음성 데이터는 서버 안 거침)      │
```

- **Socket.io**: 방 만들기, 참여, 텍스트 채팅, WebRTC 시그널링
- **WebRTC**: 실제 음성 데이터를 폰끼리 직접 전송 (서버 부하 없음!)
- **STUN 서버**: NAT/방화벽 뒤에서도 연결 가능하게 도와줌

---

## ❓ 문제 해결

**마이크가 안 돼요**
- HTTPS 주소에서만 마이크 사용 가능해요 (Railway 배포 후에는 OK)
- 브라우저에서 마이크 권한 허용했는지 확인

**음성이 안 들려요**
- 일부 학교/회사 네트워크는 P2P가 막혀 있어요
- 그런 경우 TURN 서버가 필요해요 (Metered.ca 무료 제공)

**같은 와이파이에서 테스트할 때**
- `http://내IP:3000` 으로 접속 가능 (마이크는 localhost만 예외)
