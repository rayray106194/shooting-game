const express = require('express');
const sqlite3 = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use((req, res, next) => {
    req.sessions = req.sessions || {};
    next();
});

// Database setup
const DB_PATH = path.join(__dirname, 'shooting_game.db');
const db = new sqlite3(DB_PATH);
db.pragma('journal_mode = WAL');

// Initialize tables
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        ended_at DATETIME,
        is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS player_kills (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        match_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        kills INTEGER DEFAULT 0,
        deaths INTEGER DEFAULT 0,
        FOREIGN KEY (match_id) REFERENCES matches(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
`);

// Auth middleware
function requireAuth(req, res, next) {
    const session = req.sessions[req.headers['x-session-id']];
    if (!session || !session.userId) {
        return res.status(401).json({ error: '未登入' });
    }
    req.user = session;
    next();
}

// Routes

// Login page
app.get('/login', (req, res) => {
    res.send(`
<!DOCTYPE html>
<html lang="zh-TW">
<head>
    <meta charset="UTF-8">
    <title>射擊遊戲 - 登入</title>
    <style>
        body { font-family: Arial, sans-serif; max-width: 400px; margin: 50px auto; padding: 20px; background: #1a1a2e; color: #eee; }
        input, button { width: 100%; padding: 12px; margin: 8px 0; border-radius: 4px; border: none; font-size: 16px; }
        input { background: #16213e; color: #fff; border: 1px solid #0f3460; }
        button { cursor: pointer; }
        .btn-login { background: #0ff; color: #000; font-weight: bold; }
        .btn-register { background: #0f3460; color: #0ff; border: 1px solid #0ff; }
        .error { color: #e94560; margin-bottom: 10px; }
        h2 { color: #0ff; text-align: center; }
    </style>
</head>
<body>
    <h2>🎮 射擊遊戲登入</h2>
    <div id="error" class="error"></div>
    <input type="text" id="username" placeholder="使用者名稱">
    <input type="password" id="password" placeholder="密碼">
    <button class="btn-login" onclick="doLogin()">登入</button>
    <button class="btn-register" onclick="doRegister()">註冊帳號</button>
    <script>
        const sessionId = Math.random().toString(36).substring(7);
        document.cookie = "sessionId=" + sessionId + "; path=/";
        async function doAction(action) {
            const username = document.getElementById('username').value.trim();
            const password = document.getElementById('password').value;
            if (!username || !password) {
                document.getElementById('error').textContent = '請填寫完整資訊';
                return;
            }
            const res = await fetch('/api/' + action, {
                method: 'POST',
                headers: {'Content-Type': 'application/json', 'x-session-id': sessionId},
                body: JSON.stringify({username, password})
            });
            const data = await res.json();
            if (data.error) {
                document.getElementById('error').textContent = data.error;
            } else {
                window.location.href = '/game';
            }
        }
        function doLogin() { doAction('login'); }
        function doRegister() { doAction('register'); }
    </script>
</body>
</html>
    `);
});

// Game page
app.get('/game', requireAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API: Register
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: '請填寫完整資訊' });
    }
    try {
        const hashed = await bcrypt.hash(password, 10);
        db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(username, hashed);
        res.json({ message: '註冊成功' });
    } catch (err) {
        if (err.code === 'SQLITE_CONSTRAINT') {
            return res.status(400).json({ error: '使用者名稱已存在' });
        }
        throw err;
    }
});

// API: Login
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    const sessionId = req.headers['x-session-id'];

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
        return res.status(401).json({ error: '帳號或密碼錯誤' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
        return res.status(401).json({ error: '帳號或密碼錯誤' });
    }

    req.sessions[sessionId] = { userId: user.id, username: user.username };
    res.json({ message: '登入成功', username: user.username, userId: user.id });
});

// API: Logout
app.post('/api/logout', (req, res) => {
    const sessionId = req.headers['x-session-id'];
    delete req.sessions[sessionId];
    res.json({ message: '登出成功' });
});

// API: Get current user
app.get('/api/me', (req, res) => {
    const sessionId = req.headers['x-session-id'];
    const session = req.sessions[sessionId];
    if (session?.userId) {
        res.json({ username: session.username, userId: session.userId });
    } else {
        res.status(401).json({ error: '未登入' });
    }
});

// API: Create match
app.post('/api/match/create', requireAuth, (req, res) => {
    const name = req.body.name || `Match #${Date.now()}`;
    const result = db.prepare('INSERT INTO matches (name) VALUES (?)').run(name);
    const matchId = result.lastInsertRowid;
    db.prepare('INSERT INTO player_kills (match_id, user_id, kills, deaths) VALUES (?, ?, 0, 0)').run(matchId, req.user.userId);
    res.json({ match_id: matchId, name });
});

// API: Add kill
app.post('/api/kills/add', requireAuth, (req, res) => {
    const matchId = req.body.match_id;
    db.prepare('UPDATE player_kills SET kills=kills+1 WHERE match_id=? AND user_id=?')
        .run(matchId, req.user.userId);
    res.json({ status: 'ok' });
});

// API: Die
app.post('/api/die', requireAuth, (req, res) => {
    const matchId = req.body.match_id;
    db.prepare('UPDATE player_kills SET deaths=deaths+1 WHERE match_id=? AND user_id=?')
        .run(matchId, req.user.userId);
    res.json({ status: 'ok' });
});

// API: Get rankings for a match
app.get('/api/rankings/:match_id', requireAuth, (req, res) => {
    const rows = db.prepare(`
        SELECT u.username, pk.kills, pk.deaths, m.name as match_name
        FROM player_kills pk
        JOIN users u ON u.id=pk.user_id
        JOIN matches m ON m.id=pk.match_id
        WHERE m.id=?
        ORDER BY pk.kills DESC, pk.deaths ASC
    `).all(req.params.match_id);
    res.json(rows);
});

// API: Get all active match rankings
app.get('/api/rankings', requireAuth, (req, res) => {
    const rows = db.prepare(`
        SELECT u.username, pk.kills, pk.deaths, m.name as match_name, m.id as match_id
        FROM player_kills pk
        JOIN users u ON u.id=pk.user_id
        JOIN matches m ON m.id=pk.match_id
        WHERE m.is_active=1
        ORDER BY pk.kills DESC, pk.deaths ASC
        LIMIT 20
    `).all();
    res.json(rows);
});

app.listen(PORT, () => {
    console.log(`🎮 射擊遊戲伺服器運行於 http://localhost:${PORT}`);
    console.log(`登入頁面: http://localhost:${PORT}/login`);
    console.log(`遊戲頁面: http://localhost:${PORT}/game`);
});

module.exports = app;
