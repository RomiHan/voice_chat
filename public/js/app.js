// ══════════════════════════════════════════════
//  🎤 Kids Voice Chat — 클라이언트 (app.js)
//  WebRTC로 음성통화 + Socket.io로 텍스트 채팅
// ══════════════════════════════════════════════

// ── 전역 상태 ────────────────────────────────
let socket;           // Socket.io 연결
let localStream;      // 내 마이크 스트림
let myInfo = null;    // 내 사용자 정보
let myRoomId = null;  // 현재 방 코드
let micMuted = false; // 마이크 음소거 여부
let spkMuted = false; // 스피커 음소거 여부
let selectedEmoji = '😊'; // 선택한 이모지

// socketId → RTCPeerConnection 매핑
const peers = {};
// socketId → { name, emoji, color } 매핑
const userMap = {};

// ICE 서버 목록 (STUN: NAT 뒤에서도 연결 가능하게 해줌)
const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

// ── 이모지 피커 ─────────────────────────────
const EMOJIS = ['😊','😄','🥳','😎','🤩','🐶','🐱','🐭','🐹','🐰',
                '🦊','🐻','🐼','🐨','🦁','🐸','🦋','🌸','⭐','🌈'];

document.addEventListener('DOMContentLoaded', () => {
  const picker = document.getElementById('emoji-picker');
  const btn    = document.getElementById('emoji-btn');

  // 이모지 버튼 생성
  EMOJIS.forEach(e => {
    const span = document.createElement('span');
    span.textContent = e;
    span.onclick = () => {
      selectedEmoji = e;
      btn.textContent = e;
      picker.classList.remove('open');
    };
    picker.appendChild(span);
  });

  btn.onclick = () => picker.classList.toggle('open');
  document.addEventListener('click', (ev) => {
    if (!btn.contains(ev.target) && !picker.contains(ev.target))
      picker.classList.remove('open');
  });
});

// ── Socket.io 초기화 ─────────────────────────
function initSocket() {
  socket = io();

  socket.on('connect', () => {
    console.log('✅ 서버 연결 성공');
  });

  // 새 유저 입장 → WebRTC offer 보내기
  socket.on('user-joined', async ({ user }) => {
    userMap[user.id] = user;
    addParticipant(user);
    addSysMsg(`${user.emoji} ${user.name}이(가) 입장했어요!`);
    // 내가 먼저 offer를 보냄 (polite peer)
    await createOffer(user.id);
  });

  // 유저 퇴장
  socket.on('user-left', ({ userId }) => {
    const u = userMap[userId];
    if (u) addSysMsg(`${u.emoji} ${u.name}이(가) 나갔어요`);
    removeParticipant(userId);
    closePeer(userId);
    delete userMap[userId];
  });

  // 텍스트 채팅 수신
  socket.on('chat-msg', ({ from, text }) => {
    appendMsg(from, text, from.id === socket.id);
  });

  // 시스템 메시지
  socket.on('system-msg', ({ text }) => addSysMsg(text));

  // 마이크 상태 변경
  socket.on('mic-state', ({ userId, muted }) => {
    const el = document.querySelector(`.p-mic[data-uid="${userId}"]`);
    if (el) {
      el.textContent = muted ? '🔇 음소거' : '🎤 말하는 중';
      el.className = 'p-mic' + (muted ? '' : ' speaking');
    }
  });

  // ── WebRTC 시그널링 수신 ────────────────────
  socket.on('rtc-offer', async ({ from, offer, user }) => {
    if (user) { userMap[user.id] = user; addParticipant(user); }
    const pc = getOrCreatePeer(from);
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('rtc-answer', { to: from, answer });
  });

  socket.on('rtc-answer', async ({ from, answer }) => {
    const pc = peers[from];
    if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer));
  });

  socket.on('rtc-ice', async ({ from, candidate }) => {
    const pc = peers[from];
    if (pc && candidate) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); }
      catch(e) { console.warn('ICE 오류:', e); }
    }
  });
}

// ── WebRTC 피어 연결 ────────────────────────
function getOrCreatePeer(targetId) {
  if (peers[targetId]) return peers[targetId];

  const pc = new RTCPeerConnection(ICE_SERVERS);
  peers[targetId] = pc;

  // 내 오디오 트랙 추가
  if (localStream) {
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
  }

  // ICE candidate 수집 → 상대방에게 전송
  pc.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit('rtc-ice', { to: targetId, candidate });
  };

  // 상대방 오디오 스트림 수신
  pc.ontrack = ({ streams }) => {
    const audio = new Audio();
    audio.srcObject = streams[0];
    audio.autoplay = true;
    audio.muted = spkMuted;
    audio.dataset.uid = targetId;
    document.body.appendChild(audio);
  };

  pc.onconnectionstatechange = () => {
    console.log(`피어 ${targetId}: ${pc.connectionState}`);
  };

  return pc;
}

async function createOffer(targetId) {
  const pc = getOrCreatePeer(targetId);
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('rtc-offer', { to: targetId, offer });
}

function closePeer(targetId) {
  const pc = peers[targetId];
  if (pc) { pc.close(); delete peers[targetId]; }
  const audio = document.querySelector(`audio[data-uid="${targetId}"]`);
  if (audio) audio.remove();
}

// ── 방 만들기 ────────────────────────────────
async function createRoom() {
  const userName = document.getElementById('user-name').value.trim();
  const roomName = document.getElementById('room-name-input').value.trim();
  if (!userName) return showError('이름을 입력해주세요!');

  await initMic();
  initSocket();

  socket.emit('create-room', { roomName: roomName || '우리들의 방', userName, userEmoji: selectedEmoji },
    ({ ok, roomId, user, roomName: rn }) => {
      if (!ok) return showError('방 만들기 실패 😢');
      myInfo = user;
      myRoomId = roomId;
      enterChatScreen(rn, roomId);
    }
  );
}

// ── 방 참여 ──────────────────────────────────
async function joinRoom() {
  const userName = document.getElementById('user-name').value.trim();
  const rawCode  = document.getElementById('room-code-input').value.trim().toUpperCase();
  // 하이픈 없이 7자 입력 → 자동 포맷
  const roomId   = rawCode.length === 7 ? rawCode.slice(0,3)+'-'+rawCode.slice(3) : rawCode;

  if (!userName) return showError('이름을 입력해주세요!');
  if (!roomId)   return showError('방 코드를 입력해주세요!');

  await initMic();
  initSocket();

  socket.emit('join-room', { roomId, userName, userEmoji: selectedEmoji },
    ({ ok, error, roomId: rid, user, roomName: rn, existingUsers }) => {
      if (!ok) return showError(error || '참여 실패 😢');
      myInfo = user;
      myRoomId = rid;
      // 기존 참여자 등록
      existingUsers.forEach(u => { userMap[u.id] = u; });
      enterChatScreen(rn, rid, existingUsers);
    }
  );
}

// ── 마이크 초기화 ────────────────────────────
async function initMic() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    console.log('🎤 마이크 허용됨');
  } catch (e) {
    console.warn('마이크 없음 / 거부:', e);
    localStream = null;
  }
}

// ── 채팅 화면으로 전환 ────────────────────────
function enterChatScreen(roomName, roomId, existingUsers = []) {
  document.getElementById('lobby').style.display = 'none';
  document.getElementById('chat-screen').style.display = 'flex';

  document.getElementById('room-title').textContent = roomName;
  document.getElementById('room-code-badge').textContent = `코드: ${roomId}`;
  document.getElementById('my-emoji-display').textContent = myInfo.emoji;
  document.getElementById('my-name-display').textContent = myInfo.name;
  document.getElementById('conn-badge').textContent = '● 연결됨';
  document.getElementById('conn-badge').className = 'conn-badge on';

  // 기존 참여자 렌더링
  existingUsers.forEach(u => addParticipant(u));

  addSysMsg(`🎉 ${roomName}에 입장했어요!`);
  addSysMsg(`방 코드 ${roomId} 를 친구들에게 알려주세요!`);
}

// ── 채팅 메시지 전송 ─────────────────────────
function sendChat() {
  const input = document.getElementById('msg-input');
  const text  = input.value.trim();
  if (!text || !socket) return;
  socket.emit('chat-msg', { text });
  input.value = '';
}

// ── 마이크 토글 ──────────────────────────────
function toggleMic() {
  if (!localStream) return;
  micMuted = !micMuted;
  localStream.getAudioTracks().forEach(t => t.enabled = !micMuted);

  const fab  = document.getElementById('mic-fab');
  const ctrl = document.getElementById('mic-ctrl');

  if (micMuted) {
    fab.className  = 'mic-fab muted'; fab.textContent  = '🔇';
    ctrl.className = 'ctrl muted';    ctrl.textContent = '🔇';
  } else {
    fab.className  = 'mic-fab on';   fab.textContent  = '🎤';
    ctrl.className = 'ctrl active';  ctrl.textContent = '🎤';
  }

  socket?.emit('mic-state', { muted: micMuted });
}

// ── 스피커 토글 ──────────────────────────────
function toggleSpk() {
  spkMuted = !spkMuted;
  document.querySelectorAll('audio[data-uid]').forEach(a => a.muted = spkMuted);

  const ctrl = document.getElementById('spk-ctrl');
  ctrl.textContent = spkMuted ? '🔇' : '🔊';
  ctrl.className   = spkMuted ? 'ctrl muted' : 'ctrl';
}

// ── 나가기 ───────────────────────────────────
function leaveRoom() {
  Object.keys(peers).forEach(id => closePeer(id));
  localStream?.getTracks().forEach(t => t.stop());
  socket?.disconnect();

  document.getElementById('chat-screen').style.display = 'none';
  document.getElementById('lobby').style.display = '';
  document.getElementById('participants-list').innerHTML = '';
  document.getElementById('messages').innerHTML = '';
}

// ── 방 코드 복사 ─────────────────────────────
function copyCode() {
  navigator.clipboard?.writeText(myRoomId).then(() => {
    const btn = document.getElementById('copy-btn');
    btn.textContent = '✅';
    setTimeout(() => btn.textContent = '📋', 1500);
  });
}

// ── 사이드바 토글 (모바일) ────────────────────
function toggleSidebar() {
  document.querySelector('.sidebar').classList.toggle('open');
}

// ── DOM 헬퍼들 ──────────────────────────────

function addParticipant(user) {
  const list = document.getElementById('participants-list');
  if (document.getElementById(`p-${user.id}`)) return;

  const div = document.createElement('div');
  div.className = 'participant';
  div.id = `p-${user.id}`;
  div.innerHTML = `
    <div class="p-avatar">${user.emoji}</div>
    <div class="p-details">
      <div class="p-name">${user.name}</div>
      <div class="p-mic speaking" data-uid="${user.id}">🎤 말하는 중</div>
    </div>
  `;
  list.appendChild(div);
}

function removeParticipant(userId) {
  document.getElementById(`p-${userId}`)?.remove();
}

function appendMsg(from, text, isMine = false) {
  const area = document.getElementById('messages');
  const div  = document.createElement('div');
  div.className = 'msg-wrap' + (isMine ? ' mine' : '');
  div.innerHTML = `
    <div class="msg-av">${from.emoji}</div>
    <div class="msg-content">
      <div class="msg-meta">${from.name}</div>
      <div class="msg-bubble">${escHtml(text)}</div>
    </div>
  `;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function addSysMsg(text) {
  const area = document.getElementById('messages');
  const div  = document.createElement('div');
  div.className = 'sys-msg';
  div.textContent = text;
  area.appendChild(div);
  area.scrollTop = area.scrollHeight;
}

function showError(msg) {
  const el = document.getElementById('lobby-error');
  el.textContent = msg;
  el.style.display = 'block';
  setTimeout(() => el.style.display = 'none', 3000);
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
