// 좀비 하우스 3D — 2D 덮개(HUD 캔버스): 체력바, 비네트, 피해 방향, 조준경, 쓰러짐·게임오버 색, Weapons.drawOverlay(조준선·피해 숫자)
// 논리 크기 W×360(예전 화면과 같은 좌표) — 실제 캔버스는 기기 해상도(최대 2배)로 그려 글자가 선명.
const DD = window.DD;
const S = DD.State;
const TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function normAng(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

export class Hud {
    constructor(C, cv) {
        this.C = C;
        this.cv = cv;
        this.ctx = cv ? cv.getContext('2d') : null;
        this.W = 640; this.H = 360; this.k = 1;
        this.bars = [];
        this.ind = [];
        this.time = 0;
        this.vig = { k: '', c: null };
        this.loggedErr = false;
        const B = DD.Bus;
        B.on('segment:hit', (p) => { const c = this.segPos(p); if (c) this.addInd(c[0], c[1], false); });
        B.on('segment:broken', (p) => { const c = this.segPos(p); if (c) this.addInd(c[0], c[1], true); });
        B.on('heart:hit', () => { const h = DD.Map && DD.Map.getHeart ? DD.Map.getHeart() : [15, 15]; this.addInd(h[0] + 0.5, h[1] + 0.5, true); });
    }
    segPos(p) {
        if (!p) return null;
        const segs = S.segments || [];
        for (const s of segs) if (s.id === p.id) {
            let cx = 0, cy = 0;
            for (const c of s.cells) { cx += c[0] + 0.5; cy += c[1] + 0.5; }
            return [cx / s.cells.length, cy / s.cells.length];
        }
        return null;
    }
    addInd(x, y, strong) {
        const angle = Math.atan2(y - S.py, x - S.px);
        for (const d of this.ind) {
            if (Math.abs(normAng(angle - d.angle)) < 0.45) { d.time = 1.6; d.angle = angle; d.strong = d.strong || strong; d.x = x; d.y = y; return; }
        }
        if (this.ind.length < 6) this.ind.push({ angle, time: 1.6, strong, x, y });
    }
    step(dt) {
        this.time += dt;
        for (let i = this.ind.length - 1; i >= 0; i--) { this.ind[i].time -= dt; if (this.ind[i].time <= 0) this.ind.splice(i, 1); }
    }
    resize(iw, ih, W, H) {
        if (!this.cv) return;
        this.W = W; this.H = H;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        this.k = Math.min(2.5, ih * dpr / H);
        this.cv.width = Math.round(W * this.k);
        this.cv.height = Math.round(H * this.k);
        this.vig.k = '';
    }
    clear() { if (this.ctx) { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); } }
    draw(st, isMenu, vm, downT, nightT) {
        const ctx = this.ctx;
        if (!ctx) return;
        this.clear();
        ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
        const W = this.W, H = this.H;
        if (isMenu) { this.vignette(0.55); this.bars.length = 0; return; }
        this.drawBars();
        this.vignette(0.18 + 0.25 * nightT);
        if (st === 'gameover' || st === 'ending') {
            ctx.fillStyle = st === 'gameover' ? 'rgba(60,0,0,0.45)' : 'rgba(0,0,0,0.35)';
            ctx.fillRect(0, 0, W, H);
            return;
        }
        if (this.C.zoom > 1.01) this.scope();
        if (!(DD.UI && DD.UI.ownsMinimap)) this.wedges();
        else if (this.ind.length) this.edgeGlow();
        if (DD.Weapons && DD.Weapons.drawOverlay) {
            try { DD.Weapons.drawOverlay(ctx, W, H); } catch (e) { if (!this.loggedErr) { this.loggedErr = true; console.warn('[hud overlay]', e); } }
        }
        if (downT > 0) { ctx.fillStyle = 'rgba(70,70,80,0.5)'; ctx.fillRect(0, 0, W, H); }
    }
    // 체력바·레벨 표시(actors 가 화면 좌표로 채움)
    drawBars() {
        const ctx = this.ctx;
        for (const b of this.bars) {
            if (b.lvl) {
                ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
                ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText('Lv' + b.lvl, b.x + 1, b.y + 1);
                ctx.fillStyle = '#9fe0ff'; ctx.fillText('Lv' + b.lvl, b.x, b.y);
                continue;
            }
            const w = b.w, h = b.boss ? 4 : 3;
            const x = Math.round(b.x - w / 2), y = Math.round(b.y);
            ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
            ctx.fillStyle = b.f > 0.5 ? '#7be35a' : (b.f > 0.25 ? '#ffc93c' : '#ff4b3a');
            ctx.fillRect(x, y, Math.max(1, Math.round(w * b.f)), h);
        }
        ctx.textAlign = 'left';
        this.bars.length = 0;
    }
    vignette(strength) {
        const W = this.W, H = this.H, k = this.k;
        const key = W + 'x' + H + ':' + k + ':' + ((strength * 20) | 0);
        if (this.vig.k !== key) {
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(W * k / 2)); c.height = Math.max(1, Math.round(H * k / 2));
            const g = c.getContext('2d');
            const w = c.width, h = c.height;
            const gr = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
            gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,8,' + strength.toFixed(2) + ')');
            g.fillStyle = gr; g.fillRect(0, 0, w, h);
            this.vig = { k: key, c };
        }
        this.ctx.drawImage(this.vig.c, 0, 0, W, H);
    }
    scope() {
        const ctx = this.ctx, W = this.W, H = this.H;
        const cx = W / 2, cy = H / 2, r = H * 0.46;
        ctx.save();
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, r, 0, TAU, true); ctx.fill();
        const gr = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.75)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(10,10,10,0.95)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - r, cy + 0.5); ctx.lineTo(cx - 6, cy + 0.5); ctx.moveTo(cx + 6, cy + 0.5); ctx.lineTo(cx + r, cy + 0.5);
        ctx.moveTo(cx + 0.5, cy - r); ctx.lineTo(cx + 0.5, cy - 6); ctx.moveTo(cx + 0.5, cy + 6); ctx.lineTo(cx + 0.5, cy + r);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - r, cy + 0.5); ctx.lineTo(cx - r * 0.55, cy + 0.5); ctx.moveTo(cx + r * 0.55, cy + 0.5); ctx.lineTo(cx + r, cy + 0.5);
        ctx.moveTo(cx + 0.5, cy + r * 0.55); ctx.lineTo(cx + 0.5, cy + r);
        ctx.stroke();
        ctx.lineWidth = 1;
        for (let i = 1; i <= 4; i++) { const m = i * r * 0.1; ctx.beginPath(); ctx.moveTo(cx - 3, cy + m + 0.5); ctx.lineTo(cx + 4, cy + m + 0.5); ctx.stroke(); }
        ctx.fillStyle = '#ff3b30'; ctx.fillRect(cx - 1, cy - 1, 2, 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, TAU); ctx.stroke();
        ctx.restore();
    }
    wedges() {
        const ctx = this.ctx, W = this.W, H = this.H;
        if (!this.ind.length) return;
        const cx = W / 2, cy = H / 2, rx = W * 0.46, ry = H * 0.42;
        for (const d of this.ind) {
            const rel = normAng(Math.atan2(d.y - S.py, d.x - S.px) - S.dir);
            const a = clamp(d.time / 1.6, 0, 1), pulse = 0.75 + 0.25 * Math.sin(this.time * 14), sa = rel - Math.PI / 2;
            ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ry / rx); ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(255,40,30,' + (0.85 * a * pulse).toFixed(3) + ')'; ctx.lineWidth = d.strong ? 16 : 11;
            ctx.beginPath(); ctx.arc(0, 0, rx, sa - 0.28, sa + 0.28); ctx.stroke();
            ctx.restore();
        }
    }
    edgeGlow() {
        const ctx = this.ctx, W = this.W, H = this.H;
        for (const d of this.ind) {
            const rel = normAng(Math.atan2(d.y - S.py, d.x - S.px) - S.dir);
            const a = clamp(d.time / 1.6, 0, 1) * (d.strong ? 0.55 : 0.35);
            const gx = W / 2 + Math.sin(rel) * W * 0.55, gy = H / 2 - Math.cos(rel) * H * 0.6;
            const gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, H * 0.55);
            gr.addColorStop(0, 'rgba(255,30,20,' + a.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,30,20,0)');
            ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
        }
    }
}
