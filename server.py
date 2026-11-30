from flask import Flask, request, jsonify, session, redirect, url_for
import sqlite3
import hashlib
import secrets
import os

app = Flask(__name__)
app.secret_key = secrets.token_hex(32)
DB_PATH = 'shooting_game.db'

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    cursor = conn.cursor()
    # Users table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    # Matches table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS matches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            ended_at TIMESTAMP,
            is_active INTEGER DEFAULT 1
        )
    ''')
    # Player kills table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS player_kills (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            kills INTEGER DEFAULT 0,
            deaths INTEGER DEFAULT 0,
            FOREIGN KEY (match_id) REFERENCES matches(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    ''')
    conn.commit()
    conn.close()

def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()

@app.before_request
def require_login():
    # Skip auth for public endpoints
    if request.path in ['/api/register', '/api/login', '/api/logout']:
        return
    if request.path.startswith('/api/'):
        if not session.get('user_id'):
            return jsonify({'error': '未登入'}), 401

@app.route('/')
def index():
    if session.get('user_id'):
        return redirect(url_for('game'))
    return redirect(url_for('login_page'))

@app.route('/game')
def game():
    if not session.get('user_id'):
        return redirect(url_for('login_page'))
    return app.send_static_file('index.html')

@app.route('/login')
def login_page():
    return '''
    <!DOCTYPE html>
    <html lang="zh-TW">
    <head>
        <meta charset="UTF-8">
        <title>射擊遊戲 - 登入</title>
        <style>
            body { font-family: Arial, sans-serif; max-width: 400px; margin: 50px auto; padding: 20px; }
            input, button { width: 100%; padding: 10px; margin: 5px 0; box-sizing: border-box; }
            .error { color: red; }
        </style>
    </head>
    <body>
        <h2>射擊遊戲登入</h2>
        <div id="error" class="error"></div>
        <input type="text" id="username" placeholder="使用者名稱">
        <input type="password" id="password" placeholder="密碼">
        <button onclick="login()">登入</button>
        <button onclick="register()">註冊</button>
        <script>
            async function doRequest(endpoint) {
                const username = document.getElementById('username').value;
                const password = document.getElementById('password').value;
                const res = await fetch('/api/' + endpoint, {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({username, password})
                });
                const data = await res.json();
                if (data.error) {
                    document.getElementById('error').textContent = data.error;
                } else {
                    window.location.href = '/game';
                }
            }
            function login() { doRequest('login'); }
            function register() { doRequest('register'); }
        </script>
    </body>
    </html>
    '''

# API endpoints
@app.route('/api/register', methods=['POST'])
def api_register():
    data = request.json
    username = data.get('username', '').strip()
    password = data.get('password', '')
    if not username or not password:
        return jsonify({'error': '請填寫完整資訊'}), 400
    hashed = hash_password(password)
    try:
        conn = get_db()
        conn.execute('INSERT INTO users (username, password_hash) VALUES (?, ?)', (username, hashed))
        conn.commit()
        conn.close()
        return jsonify({'message': '註冊成功'})
    except sqlite3.IntegrityError:
        return jsonify({'error': '使用者名稱已存在'}), 400

@app.route('/api/login', methods=['POST'])
def api_login():
    data = request.json
    username = data.get('username', '')
    password = data.get('password', '')
    conn = get_db()
    user = conn.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
    conn.close()
    if not user or user['password_hash'] != hash_password(password):
        return jsonify({'error': '帳號或密碼錯誤'}), 401
    session['user_id'] = user['id']
    session['username'] = user['username']
    return jsonify({'message': '登入成功', 'username': user['username']})

@app.route('/api/logout', methods=['POST'])
def api_logout():
    session.clear()
    return jsonify({'message': '登出成功'})

@app.route('/api/match/create', methods=['POST'])
def create_match():
    name = request.json.get('name', f'Match #{secrets.randbelow(9999)}')
    conn = get_db()
    cur = conn.execute('INSERT INTO matches (name) VALUES (?)', (name,))
    conn.commit()
    match_id = cur.lastrowid
    conn.execute('INSERT INTO player_kills (match_id, user_id, kills, deaths) VALUES (?, ?, 0, 0)',
                 (match_id, session['user_id']))
    conn.commit()
    conn.close()
    session['match_id'] = match_id  # Store match_id in session for subsequent API calls
    return jsonify({'match_id': match_id, 'name': name})

@app.route('/api/kills/add', methods=['POST'])
def add_kill():
    conn = get_db()
    conn.execute('UPDATE player_kills SET kills=kills+1 WHERE match_id=? AND user_id=?',
                 (session['match_id'], session['user_id']))
    conn.commit()
    conn.close()
    return jsonify({'status': 'ok'})

@app.route('/api/die', methods=['POST'])
def die():
    conn = get_db()
    conn.execute('UPDATE player_kills SET deaths=deaths+1 WHERE match_id=? AND user_id=?',
                 (session['match_id'], session['user_id']))
    conn.commit()
    conn.close()
    return jsonify({'status': 'ok'})

@app.route('/api/rankings', methods=['GET'])
def rankings():
    conn = get_db()
    rows = conn.execute('''
        SELECT u.username, pk.kills, pk.deaths, m.name as match_name
        FROM player_kills pk
        JOIN users u ON u.id=pk.user_id
        JOIN matches m ON m.id=pk.match_id
        WHERE m.is_active=1
        ORDER BY pk.kills DESC, pk.deaths ASC
        LIMIT 20
    ''').fetchall()
    conn.close()
    return jsonify([dict(row) for row in rows])

@app.route('/api/current-user', methods=['GET'])
def current_user():
    return jsonify({'username': session.get('username'), 'user_id': session.get('user_id')})

@app.after_request
def set_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    return response

if __name__ == '__main__':
    os.makedirs('static', exist_ok=True)
    init_db()
    app.run(debug=True, port=5000)
