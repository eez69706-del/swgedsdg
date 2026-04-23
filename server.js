const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(__dirname));

const DATA_FILE = path.join(__dirname, 'database.json');

// ===== Default data =====
const DEFAULT_DATA = {
  users: [
    {
      id: 1,
      name: "المدير العام",
      phone: "0500000000",
      department: "الإدارة",
      password: "admin123",
      role: "admin",
      rank: "مدير نظام",
      rankHistory: [{ rank: "مدير نظام", date: new Date().toISOString(), reason: "تعيين أولي" }],
      permissions: {
        attendance: true, leave: true, resign: true, viewHistory: true,
        viewStats: true, viewTeamAttendance: true, viewTeamRequests: true,
        addUsers: true, editPermissions: true, viewAllAttendance: true,
        processRequests: true, viewReports: true, deleteUsers: true, requestPromotion: false
      },
      createdAt: new Date().toISOString()
    }
  ],
  sessions: [],
  requests: [],
  logs: [],
  promotions: [],
  customRoles: {},
  meetings: [],
  chatMessages: []
};

// ===== Read / Write =====
function readData() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_DATA, null, 2));
      return DEFAULT_DATA;
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    // ضمان وجود chatMessages
    if (!data.chatMessages) data.chatMessages = [];
    if (!data.meetings) data.meetings = [];
    return data;
  } catch (err) {
    console.error('Error reading data:', err);
    return { ...DEFAULT_DATA };
  }
}

function writeData(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    return true;
  } catch (err) {
    console.error('Error writing data:', err);
    return false;
  }
}

// ===== REST API =====

// جلب كل البيانات
app.get('/api/data', (req, res) => {
  res.json(readData());
});

// حفظ البيانات
app.post('/api/data', (req, res) => {
  const incoming = req.body;
  const current = readData();
  if (incoming.users !== undefined) current.users = incoming.users;
  if (incoming.sessions !== undefined) current.sessions = incoming.sessions;
  if (incoming.requests !== undefined) current.requests = incoming.requests;
  if (incoming.logs !== undefined) current.logs = incoming.logs;
  if (incoming.promotions !== undefined) current.promotions = incoming.promotions;
  if (incoming.customRoles !== undefined) current.customRoles = incoming.customRoles;
  if (incoming.meetings !== undefined) current.meetings = incoming.meetings;
  if (incoming.chatMessages !== undefined) current.chatMessages = incoming.chatMessages;
  const ok = writeData(current);
  res.json({ success: ok });
});

// ===== Users =====
app.get('/api/users', (req, res) => {
  res.json(readData().users);
});

app.post('/api/users', (req, res) => {
  const data = readData();
  const user = req.body;
  user.id = data.users.length > 0 ? Math.max(...data.users.map(u => u.id)) + 1 : 1;
  user.createdAt = new Date().toISOString();
  data.users.push(user);
  writeData(data);
  io.emit('dataUpdated', { users: data.users });
  res.json({ success: true, user });
});

app.put('/api/users/:id', (req, res) => {
  const data = readData();
  const idx = data.users.findIndex(u => u.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'User not found' });
  data.users[idx] = { ...data.users[idx], ...req.body };
  writeData(data);
  io.emit('dataUpdated', { users: data.users });
  res.json({ success: true, user: data.users[idx] });
});

app.delete('/api/users/:id', (req, res) => {
  const data = readData();
  data.users = data.users.filter(u => u.id !== parseInt(req.params.id));
  writeData(data);
  io.emit('dataUpdated', { users: data.users });
  res.json({ success: true });
});

// ===== Auth =====
app.post('/api/login', (req, res) => {
  const { phone, password } = req.body;
  const data = readData();
  const user = data.users.find(u => u.phone === phone && u.password === password);
  if (!user) return res.status(401).json({ error: 'بيانات خاطئة' });
  // تسجيل في اللوج
  data.logs.push({ id: data.logs.length + 1, userId: user.id, username: user.name, action: 'login', timestamp: new Date().toISOString() });
  writeData(data);
  res.json({ success: true, user });
});

// ===== Sessions (حضور) =====
app.get('/api/sessions', (req, res) => {
  res.json(readData().sessions);
});

app.post('/api/sessions', (req, res) => {
  const data = readData();
  const session = req.body;
  session.id = data.sessions.length + 1;
  data.sessions.push(session);
  writeData(data);
  io.emit('dataUpdated', { sessions: data.sessions });
  res.json({ success: true, session });
});

app.put('/api/sessions/:id', (req, res) => {
  const data = readData();
  const idx = data.sessions.findIndex(s => s.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Session not found' });
  data.sessions[idx] = { ...data.sessions[idx], ...req.body };
  writeData(data);
  io.emit('dataUpdated', { sessions: data.sessions });
  res.json({ success: true, session: data.sessions[idx] });
});

// ===== Requests (إجازات/استقالات) =====
app.get('/api/requests', (req, res) => {
  res.json(readData().requests);
});

app.post('/api/requests', (req, res) => {
  const data = readData();
  const request = req.body;
  request.id = data.requests.length + 1;
  request.createdAt = new Date().toISOString();
  request.status = 'معلق';
  data.requests.push(request);
  writeData(data);
  io.emit('dataUpdated', { requests: data.requests });
  res.json({ success: true, request });
});

app.put('/api/requests/:id', (req, res) => {
  const data = readData();
  const idx = data.requests.findIndex(r => r.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Request not found' });
  data.requests[idx] = { ...data.requests[idx], ...req.body };
  writeData(data);
  io.emit('dataUpdated', { requests: data.requests });
  res.json({ success: true, request: data.requests[idx] });
});

// ===== Meetings =====
app.get('/api/meetings', (req, res) => {
  res.json(readData().meetings);
});

app.post('/api/meetings', (req, res) => {
  const data = readData();
  const meeting = req.body;
  meeting.id = data.meetings.length + 1;
  meeting.createdAt = new Date().toISOString();
  data.meetings.push(meeting);
  writeData(data);
  io.emit('dataUpdated', { meetings: data.meetings });
  res.json({ success: true, meeting });
});

app.put('/api/meetings/:id', (req, res) => {
  const data = readData();
  const idx = data.meetings.findIndex(m => m.id === parseInt(req.params.id));
  if (idx === -1) return res.status(404).json({ error: 'Meeting not found' });
  data.meetings[idx] = { ...data.meetings[idx], ...req.body };
  writeData(data);
  io.emit('dataUpdated', { meetings: data.meetings });
  res.json({ success: true });
});

app.delete('/api/meetings/:id', (req, res) => {
  const data = readData();
  data.meetings = data.meetings.filter(m => m.id !== parseInt(req.params.id));
  writeData(data);
  io.emit('dataUpdated', { meetings: data.meetings });
  res.json({ success: true });
});

// ===== Chat Messages =====
app.get('/api/chat', (req, res) => {
  res.json(readData().chatMessages || []);
});

app.post('/api/chat', (req, res) => {
  const data = readData();
  if (!data.chatMessages) data.chatMessages = [];
  const msg = req.body;
  msg.id = data.chatMessages.length + 1;
  msg.timestamp = new Date().toISOString();
  data.chatMessages.push(msg);
  // احتفظ بآخر 500 رسالة فقط
  if (data.chatMessages.length > 500) data.chatMessages = data.chatMessages.slice(-500);
  writeData(data);
  io.emit('newChatMessage', msg);
  res.json({ success: true, message: msg });
});

// ===== Logs =====
app.get('/api/logs', (req, res) => {
  res.json(readData().logs);
});

app.post('/api/logs', (req, res) => {
  const data = readData();
  const log = req.body;
  log.id = data.logs.length + 1;
  log.timestamp = new Date().toISOString();
  data.logs.push(log);
  writeData(data);
  res.json({ success: true });
});

// ===== Socket.IO =====
io.on('connection', (socket) => {
  console.log('✅ مستخدم متصل:', socket.id);

  // إرسال البيانات الحالية عند الاتصال
  socket.emit('initialData', readData());

  socket.on('updateData', (incoming) => {
    const current = readData();
    if (incoming.users !== undefined) current.users = incoming.users;
    if (incoming.sessions !== undefined) current.sessions = incoming.sessions;
    if (incoming.requests !== undefined) current.requests = incoming.requests;
    if (incoming.logs !== undefined) current.logs = incoming.logs;
    if (incoming.promotions !== undefined) current.promotions = incoming.promotions;
    if (incoming.customRoles !== undefined) current.customRoles = incoming.customRoles;
    if (incoming.meetings !== undefined) current.meetings = incoming.meetings;
    if (incoming.chatMessages !== undefined) current.chatMessages = incoming.chatMessages;
    writeData(current);
    socket.broadcast.emit('dataUpdated', incoming);
  });

  socket.on('sendNotification', (notification) => {
    socket.broadcast.emit('receiveNotification', notification);
  });

  socket.on('chatMessage', (msg) => {
    const data = readData();
    if (!data.chatMessages) data.chatMessages = [];
    msg.id = data.chatMessages.length + 1;
    msg.timestamp = new Date().toISOString();
    data.chatMessages.push(msg);
    if (data.chatMessages.length > 500) data.chatMessages = data.chatMessages.slice(-500);
    writeData(data);
    io.emit('newChatMessage', msg);
  });

  socket.on('disconnect', () => {
    console.log('❌ مستخدم قطع الاتصال:', socket.id);
  });
});

// ===== Start Server =====
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 السيرفر شغال على المنفذ ${PORT}`);
});
