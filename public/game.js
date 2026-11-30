// Game Engine
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
let gameState = 'idle'; // idle, playing, dead
let targets = [];
let particles = [];
let mouseX = 0, mouseY = 0;
let spawnTimer = 0;

// Resize canvas
function resize() {
    const area = document.getElementById('game-area');
    canvas.width = area.clientWidth;
    canvas.height = area.clientHeight;
}
window.addEventListener('resize', resize);
setTimeout(resize, 100);

// Target class
class Target {
    constructor() {
        this.radius = 25 + Math.random() * 20;
        this.x = this.radius + Math.random() * (canvas.width - this.radius * 2);
        this.y = this.radius + 50 + Math.random() * (canvas.height - this.radius * 2 - 50);
        this.speed = 1.5 + Math.random() * 2.5;
        this.dx = (Math.random() < 0.5 ? -1 : 1) * this.speed;
        this.dy = (Math.random() < 0.5 ? -1 : 1) * this.speed * 0.7;
        this.hue = Math.random() * 60 + 330; // Red-pink range
        this.life = 150 + Math.random() * 100;
        this.pulse = 0;
    }

    update() {
        this.x += this.dx;
        this.y += this.dy;
        this.pulse += 0.1;

        // Bounce off walls
        if (this.x < this.radius || this.x > canvas.width - this.radius) this.dx *= -1;
        if (this.y < this.radius || this.y > canvas.height - this.radius) this.dy *= -1;

        // Keep in bounds
        this.x = Math.max(this.radius, Math.min(canvas.width - this.radius, this.x));
        this.y = Math.max(this.radius, Math.min(canvas.height - this.radius, this.y));

        this.life--;
    }

    draw() {
        const pulseScale = 1 + Math.sin(this.pulse) * 0.1;
        const r = this.radius * pulseScale;

        // Outer glow
        const gradient = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, r * 1.5);
        gradient.addColorStop(0, `hsla(${this.hue}, 80%, 60%, 0.8)`);
        gradient.addColorStop(1, `hsla(${this.hue}, 80%, 60%, 0)`);
        ctx.beginPath();
        ctx.arc(this.x, this.y, r * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();

        // Main circle
        ctx.beginPath();
        ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `hsl(${this.hue}, 80%, 55%)`;
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();

        // Inner circle
        ctx.beginPath();
        ctx.arc(this.x, this.y, r * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.closePath();

        // Life indicator ring
        const lifeRatio = this.life / 250;
        ctx.beginPath();
        ctx.arc(this.x, this.y, r + 5, -Math.PI/2, -Math.PI/2 + Math.PI * 2 * lifeRatio);
        ctx.strokeStyle = `hsla(${this.hue}, 100%, 70%, 0.5)`;
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    hitTest(x, y) {
        const dx = x - this.x, dy = y - this.y;
        return dx * dx + dy * dy <= this.radius * this.radius;
    }
}

// Particle class for hit effects
class Particle {
    constructor(x, y, hue) {
        this.x = x;
        this.y = y;
        this.hue = hue;
        this.angle = Math.random() * Math.PI * 2;
        this.speed = 2 + Math.random() * 4;
        this.vx = Math.cos(this.angle) * this.speed;
        this.vy = Math.sin(this.angle) * this.speed;
        this.life = 30 + Math.random() * 20;
        this.size = 3 + Math.random() * 4;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.vx *= 0.95;
        this.vy *= 0.95;
        this.life--;
        this.size *= 0.95;
    }

    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${this.hue}, 100%, 60%, ${this.life / 50})`;
        ctx.fill();
    }
}

// Spawn targets periodically
function spawnTargets() {
    if (gameState !== 'playing') return;
    spawnTimer++;
    if (spawnTimer % 60 === 0 && targets.length < 10) {
        targets.push(new Target());
    }

    // Auto-remove old targets
    targets = targets.filter(t => t.life > 0);
}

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

    // Check hits (reverse order for top-most first)
    let hit = false;
    for (let i = targets.length - 1; i >= 0; i--) {
        if (targets[i].hitTest(x, y)) {
            // Create explosion particles
            for (let j = 0; j < 15; j++) {
                particles.push(new Particle(targets[i].x, targets[i].y, targets[i].hue));
            }
            targets.splice(i, 1);
            state.kills++;
            state.score += 100;
            hit = true;
            break;
        }
    }

    if (hit) {
        syncKill();
    }

    // Miss penalty - small chance of being shot back
    if (!hit && Math.random() < 0.03) {
        takeDamage();
    }
});

function takeDamage() {
    state.deaths++;
    syncDeath();

    // Flash red
    document.getElementById('game-area').style.boxShadow = 'inset 0 0 100px rgba(233,69,96,0.5)';
    setTimeout(() => {
        document.getElementById('game-area').style.boxShadow = '';
    }, 200);

    if (state.deaths >= state.maxDeaths) {
        endGame();
    }
    updateUI();
}

function startGame() {
    gameState = 'playing';
    state.kills = 0;
    state.deaths = 0;
    state.score = 0;
    targets = [];
    particles = [];
    spawnTimer = 0;

    document.getElementById('start-screen').style.display = 'none';
    document.getElementById('dead-overlay').classList.remove('show');

    updateUI();
    spawnInitialTargets();
}

function spawnInitialTargets() {
    for (let i = 0; i < 5; i++) {
        targets.push(new Target());
    }
}

function endGame() {
    gameState = 'dead';
    document.getElementById('final-kills').textContent = state.kills;
    document.getElementById('dead-overlay').classList.add('show');
    loadRankings();
}

// Keyboard controls
document.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
        if (gameState === 'dead') startGame();
    }
});

// Render functions
function drawGrid() {
    ctx.strokeStyle = 'rgba(0,255,255,0.05)';
    ctx.lineWidth = 1;
    const gridSize = 50;

    for (let x = 0; x < canvas.width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }
}

function drawCrosshair() {
    ctx.strokeStyle = '#0ff';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#0ff';
    ctx.shadowBlur = 10;

    // Cross lines
    ctx.beginPath();
    ctx.moveTo(mouseX - 20, mouseY);
    ctx.lineTo(mouseX + 20, mouseY);
    ctx.moveTo(mouseX, mouseY - 20);
    ctx.lineTo(mouseX, mouseY + 20);
    ctx.stroke();

    // Circle
    ctx.beginPath();
    ctx.arc(mouseX, mouseY, 12, 0, Math.PI * 2);
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(mouseX, mouseY, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#0ff';
    ctx.fill();

    ctx.shadowBlur = 0;
}

// Main render loop
function render() {
    // Clear with fade effect
    ctx.fillStyle = 'rgba(10, 10, 26, 0.3)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawGrid();

    // Update and draw targets
    spawnTargets();
    targets.forEach(t => {
        t.update();
        t.draw();
    });

    // Update and draw particles
    particles = particles.filter(p => p.life > 0);
    particles.forEach(p => {
        p.update();
        p.draw();
    });

    // Draw crosshair
    drawCrosshair();

    requestAnimationFrame(render);
}

// Make functions available globally
window.startGame = startGame;
window.syncKill = syncKill;
window.syncDeath = syncDeath;
window.takeDamage = takeDamage;
window.endGame = endGame;

// Start game loop
render();
