// Game State
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let gameState = 'idle'; // idle, playing, dead
let kills = 0;
let deaths = 0;
let targets = [];
let mouseX = 0, mouseY = 0;

// Resize canvas
function resize() {
    const area = document.getElementById('game-area');
    canvas.width = area.clientWidth;
    canvas.height = area.clientHeight;
}
window.addEventListener('resize', resize);
resize();

// Target class
class Target {
    constructor() {
        this.radius = 20 + Math.random() * 15;
        this.x = this.radius + Math.random() * (canvas.width - this.radius * 2);
        this.y = this.radius + Math.random() * (canvas.height - this.radius * 2);
        this.speed = 1 + Math.random() * 2;
        this.dx = (Math.random() - 0.5) * this.speed * 2;
        this.dy = (Math.random() - 0.5) * this.speed * 2;
        this.color = `hsl(${Math.random() * 60 + 330}, 80%, 55%)`;
        this.life = 120 + Math.random() * 60; // frames
    }
    update() {
        this.x += this.dx;
        this.y += this.dy;
        if (this.x < this.radius || this.x > canvas.width - this.radius) this.dx *= -1;
        if (this.y < this.radius || this.y > canvas.height - this.radius) this.dy *= -1;
        this.life--;
    }
    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
        // Inner circle
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.closePath();
    }
    hitTest(x, y) {
        const dx = x - this.x, dy = y - this.y;
        return dx * dx + dy * dy <= this.radius * this.radius;
    }
}

// Spawn targets periodically
setInterval(() => {
    if (gameState === 'playing' && targets.length < 8) {
        targets.push(new Target());
    }
}, 800);

// Mouse tracking
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;
});

// Click to shoot
canvas.addEventListener('click', (e) => {
    if (gameState !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    let hit = false;
    // Check from last to first (top-most first)
    for (let i = targets.length - 1; i >= 0; i--) {
        if (targets[i].hitTest(x, y)) {
            targets.splice(i, 1);
            kills++;
            syncStats();
            hit = true;
            break;
        }
    }

    // Enemy "shoots back" when you miss sometimes
    if (!hit && Math.random() < 0.05) {
        takeDamage();
    }
});

function takeDamage() {
    deaths++;
    document.getElementById('deaths-count').textContent = deaths;
    document.getElementById('my-deaths').textContent = deaths;
    syncDie();

    // Show death overlay briefly
    document.getElementById('dead-overlay').style.display = 'flex';
    setTimeout(() => {
        document.getElementById('dead-overlay').style.display = 'none';
        if (deaths >= 10) {
            endGame();
        }
    }, 500);
}

function startGame() {
    gameState = 'playing';
    kills = 0;
    deaths = 0;
    targets = [];
    document.getElementById('start-screen').style.display = 'none';
    document.getElementById('kills-count').textContent = '0';
    document.getElementById('deaths-count').textContent = '0';
    document.getElementById('score').textContent = '0';
    document.getElementById('my-kills').textContent = '0';
    document.getElementById('my-deaths').textContent = '0';
    spawnInitialTargets();
}

function spawnInitialTargets() {
    for (let i = 0; i < 4; i++) {
        targets.push(new Target());
    }
}

function endGame() {
    gameState = 'dead';
    document.getElementById('dead-overlay').style.display = 'flex';
    document.getElementById('dead-overlay').textContent = `遊戲結束！擊殺: ${kills}`;
}

// Keyboard shortcut
document.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
        if (gameState === 'dead') startGame();
    }
});

// Render loop
function drawCrosshair() {
    ctx.strokeStyle = '#0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mouseX - 15, mouseY);
    ctx.lineTo(mouseX + 15, mouseY);
    ctx.moveTo(mouseX, mouseY - 15);
    ctx.lineTo(mouseX, mouseY + 15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mouseX, mouseY, 8, 0, Math.PI * 2);
    ctx.stroke();
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw grid background
    ctx.strokeStyle = '#0a2a3a';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    // Update and draw targets
    targets = targets.filter(t => t.life > 0);
    targets.forEach(t => {
        t.update();
        t.draw();
    });

    drawCrosshair();

    // Update score display
    document.getElementById('kills-count').textContent = kills;
    document.getElementById('score').textContent = kills * 100;
    document.getElementById('my-kills').textContent = kills;

    requestAnimationFrame(render);
}

render();

// Sync initial stats on game start
async function syncStats() {
    try {
        await fetch('/api/kills/add', {method: 'POST'});
        await fetch('/api/rankings').then(r => r.json()).then(rankings => {
            const list = document.getElementById('rankings-list');
            list.innerHTML = rankings.map((r, i) =>
                `<div class="rank-item">
                    <span>${i+1}. ${r.username}</span>
                    <span>Kills: ${r.kills} | Deaths: ${r.deaths}</span>
                </div>`
            ).join('');
        }).catch(()=>{});
    } catch(e) {}
}

async function syncDie() {
    try {
        await fetch('/api/die', {method: 'POST'});
    } catch(e) {}
}

// Override the inline script's versions
window.syncStats = syncStats;
window.syncDie = syncDie;
window.startGame = startGame;
window.logout = async () => {
    await fetch('/api/logout', {method: 'POST'});
    window.location.href = '/login';
};
