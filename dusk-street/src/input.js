// Keyboard + touch input, normalised into one controls object per frame.
import { clamp } from './util.js';

export class Input {
  constructor(els) {
    this.els = els;
    this.keys = new Set();
    this.stick = { active: false, id: null, x: 0, y: 0 };
    this.look = { active: false, id: null, dx: 0, dy: 0 };
    this.held = { brake: false, run: false };
    this.actionEdge = false;
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE') this.actionEdge = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    this.bindStick();
    this.bindButtons();
    this.bindLook();
  }

  bindStick() {
    const el = this.els.stick;
    const nub = this.els.nub;
    if (!el) return;
    const R = 46;
    const setFrom = (ev) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      let dx = ev.clientX - cx;
      let dy = ev.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      this.stick.x = dx / R;
      this.stick.y = -dy / R;
      nub.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      this.stick.active = true;
      this.stick.id = ev.pointerId;
      el.setPointerCapture(ev.pointerId);
      setFrom(ev);
    });
    el.addEventListener('pointermove', (ev) => {
      if (!this.stick.active || ev.pointerId !== this.stick.id) return;
      setFrom(ev);
    });
    const end = (ev) => {
      if (ev.pointerId !== this.stick.id) return;
      this.stick.active = false;
      this.stick.id = null;
      this.stick.x = 0;
      this.stick.y = 0;
      nub.style.transform = 'translate(0px, 0px)';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  bindButtons() {
    const bind = (el, down, up) => {
      if (!el) return;
      el.addEventListener('pointerdown', (ev) => { ev.preventDefault(); down(); });
      el.addEventListener('pointerup', (ev) => { ev.preventDefault(); if (up) up(); });
      el.addEventListener('pointercancel', () => { if (up) up(); });
      el.addEventListener('pointerleave', () => { if (up) up(); });
    };
    bind(this.els.btnAction, () => { this.actionEdge = true; });
    bind(this.els.btnBrake, () => { this.held.brake = true; this.els.btnBrake.classList.add('held'); }, () => { this.held.brake = false; this.els.btnBrake.classList.remove('held'); });
    bind(this.els.btnRun, () => { this.held.run = true; this.els.btnRun.classList.add('held'); }, () => { this.held.run = false; this.els.btnRun.classList.remove('held'); });
    bind(this.els.btnHorn, () => { this.hornEdge = true; this.els.btnHorn.classList.add('held'); }, () => { this.els.btnHorn.classList.remove('held'); });
  }

  bindLook() {
    const zones = [this.els.look, this.els.canvas].filter(Boolean);
    for (const zone of zones) {
      zone.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        this.look.active = true;
        this.look.id = ev.pointerId;
        this.lastX = ev.clientX;
        this.lastY = ev.clientY;
        if (zone.setPointerCapture) zone.setPointerCapture(ev.pointerId);
      });
      zone.addEventListener('pointermove', (ev) => {
        if (!this.look.active || ev.pointerId !== this.look.id) return;
        this.look.dx += ev.clientX - this.lastX;
        this.look.dy += ev.clientY - this.lastY;
        this.lastX = ev.clientX;
        this.lastY = ev.clientY;
      });
      const end = (ev) => {
        if (ev.pointerId !== this.look.id) return;
        this.look.active = false;
        this.look.id = null;
      };
      zone.addEventListener('pointerup', end);
      zone.addEventListener('pointercancel', end);
    }
  }

  poll(mode) {
    const k = this.keys;
    const left = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const right = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    const back = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    const space = k.has('Space');

    const sx = this.stick.x;
    const sy = this.stick.y;

    const out = {
      forward: 0, strafe: 0, steer: 0, throttle: 0, brake: 0,
      handbrake: false, run: false, lookDx: 0, lookDy: 0, action: false,
    };

    if (mode === 'car') {
      out.steer = clamp((left - right) + sx, -1, 1);
      const stickThrottle = sy > 0.12 ? sy : 0;
      const stickBrake = sy < -0.12 ? -sy : 0;
      out.throttle = clamp((fwd - back) + stickThrottle, -1, 1);
      out.brake = clamp(Math.max(stickBrake, this.held.brake ? 1 : 0, back && !fwd ? 1 : 0), 0, 1);
      if (fwd) out.throttle = Math.max(out.throttle, 1);
      out.handbrake = space;
    } else {
      out.forward = clamp((fwd - back) + sy, -1, 1);
      out.strafe = clamp((right - left) + sx, -1, 1);
      out.run = shift || this.held.run;
    }

    out.lookDx = this.look.dx;
    out.lookDy = this.look.dy;
    out.action = this.actionEdge;
    out.horn = this.hornEdge;
    this.hornEdge = false;
    this.look.dx = 0;
    this.look.dy = 0;
    this.actionEdge = false;
    return out;
  }
}
