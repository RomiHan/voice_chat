// ─────────────────────────────────────────────
//  🎤 Kids Voice Chat — 시그널링 서버
//  역할: 방 관리 + WebRTC 연결 중계 + 텍스트 채팅
// ─────────────────────────────────────────────
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// 정적 파일 (HTML/CSS/JS) 제공
app.use(express.static(path.join(__dirname, '../public')));

// ── 방 정보 저장소 ──────────────────────────────
// rooms[roomId] = { id, name, emoji, users: Map }
// users Map: socketId → { id, name, color, emoji }
const rooms = {};

// 랜덤 방 코드 생성 (예: ABC-1234)
function makeRoomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const nums = '23456789';
  const L = () => letters[Math.floor(Math.random() * letters.length)];
  const N = () => nums[Math.floor(Math.random() * nums.length)];
  return `${L()}${L()}${L()}-${N()}${N()}${N()}${N()}`;
}

// 사용자 색상 팔레트
const COLORS = ['#7C3AED','#0F766E','#C2410C','#BE185D','#B45309','#1D4ED8','#047857','#DC2626'];

// ── Socket.io 이벤트 ────────────────────────────
io.on('connection', (socket) => {
  console.log(`✅ 연결: ${socket.id}`);

  // 1) 방 만들기
  socket.on('create-room', ({ roomName, userName, userEmoji }, callback) => {
    const roomId = makeRoomCode();
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];

    rooms[roomId] = {
      id: roomId,
      name: roomName || '우리들의 방',
      emoji: '🏠',
      users: new Map()
    };

    const user = { id: socket.id, name: userName, emoji: userEmoji || '😊', color };
    rooms[roomId].users.set(socket.id, user);

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.user = user;

    console.log(`🏠 방 생성: ${roomId} by ${userName}`);
    callback({ ok: true, roomId, user, roomName: rooms[roomId].name });
  });

  // 2) 방 참여
  socket.on('join-room', ({ roomId, userName, userEmoji }, callback) => {
    const room = rooms[roomId];
    if (!room) return callback({ ok: false, error: '방을 찾을 수 없어요 😢' });

    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const user = { id: socket.id, name: userName, emoji: userEmoji || '😊', color };
    room.users.set(socket.id, user);

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.user = user;

    // 기존 참여자 목록 전달
    const existingUsers = [...room.users.values()].filter(u => u.id !== socket.id);

    // 기존 참여자들에게 새 사람 알림
    socket.to(roomId).emit('user-joined', { user });

    // 입장 시스템 메시지
    io.to(roomId).emit('system-msg', { text: `${user.emoji} ${user.name}이(가) 입장했어요!` });

    console.log(`👋 입장: ${userName} → ${roomId}`);
    callback({ ok: true, roomId, user, roomName: room.name, existingUsers });
  });

  // 3) 텍스트 채팅 메시지
  socket.on('chat-msg', ({ text }) => {
    const roomId = socket.data.roomId;
    const user = socket.data.user;
    if (!roomId || !user || !text.trim()) return;

    io.to(roomId).emit('chat-msg', {
      from: user,
      text: text.trim(),
      time: Date.now()
    });
  });

  // 4) WebRTC 시그널링 (offer / answer / ICE candidate)
  socket.on('rtc-offer', ({ to, offer }) => {
    socket.to(to).emit('rtc-offer', { from: socket.id, offer, user: socket.data.user });
  });

  socket.on('rtc-answer', ({ to, answer }) => {
    socket.to(to).emit('rtc-answer', { from: socket.id, answer });
  });

  socket.on('rtc-ice', ({ to, candidate }) => {
    socket.to(to).emit('rtc-ice', { from: socket.id, candidate });
  });

  // 5) 마이크 상태 변경 알림
  socket.on('mic-state', ({ muted }) => {
    const roomId = socket.data.roomId;
    const user = socket.data.user;
    if (!roomId || !user) return;
    socket.to(roomId).emit('mic-state', { userId: socket.id, muted });
  });

  // 6) 연결 종료
  socket.on('disconnect', () => {
    const roomId = socket.data.roomId;
    const user = socket.data.user;
    if (!roomId || !rooms[roomId]) return;

    rooms[roomId].users.delete(socket.id);
    io.to(roomId).emit('user-left', { userId: socket.id });
    io.to(roomId).emit('system-msg', { text: `${user?.emoji || ''} ${user?.name || '누군가'}이(가) 나갔어요` });

    // 방이 비면 삭제
    if (rooms[roomId].users.size === 0) {
      delete rooms[roomId];
      console.log(`🗑️  방 삭제: ${roomId}`);
    }

    console.log(`❌ 퇴장: ${user?.name} from ${roomId}`);
  });
});

// ── 서버 시작 ────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀 서버 시작! http://localhost:${PORT}\n`);
});
