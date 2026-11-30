export class HorrorDirector {
  constructor(random = Math.random) {
    this.random = random;
    this.position = null;
    this.reset(false);
  }

  choosePosition() {
    const side = this.position ? (this.position.x < .5 ? 1 : 0) : Math.floor(this.random() * 2);
    this.position = { x: (side ? .70 : .18) + this.random() * .12, y: .36 + this.random() * .1 };
  }

  reset(active) {
    this.active = active;
    this.phase = 'waiting';
    this.timer = 2.5 + this.random() * 3.5;
    this.reveal = 0;
    this.stare = 0;
    this.proximity = 0;
    this.seen = false;
    this.away = 0;
    if (active) this.choosePosition();
  }

  advance(dt, { mode, aiming, watching = aiming, enabled = true }) {
    const events = [];
    if (!this.active || !enabled) return events;
    dt = Math.max(0, Math.min(dt, .1));
    if (['glimpse', 'lurking'].includes(this.phase) && watching != null) {
      if (watching) {
        if (this.seen && this.away >= .8) {
          this.proximity = 1;
          events.push('closer');
          if (mode === 'cctv' && this.phase === 'lurking') { this.phase = 'glimpse'; this.timer = 1.2; }
        }
        this.seen = true;
        this.away = 0;
      } else if (this.seen) this.away += dt;
    }
    if (this.phase === 'waiting') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = mode === 'cctv' ? 'glimpse' : 'lurking';
        this.timer = mode === 'cctv' ? 1.2 : 5 + this.random() * 3;
        if (mode === 'cctv') events.push('glimpse');
      }
    } else if (this.phase === 'glimpse') {
      this.timer -= dt;
      if (this.timer <= 0 || mode !== 'cctv') {
        this.phase = 'lurking';
        this.timer = 5 + this.random() * 3;
        events.push('vanish');
      }
    } else if (this.phase === 'lurking') {
      if (mode === 'cctv') {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.choosePosition();
          this.phase = 'waiting';
          this.timer = 2 + this.random() * 3;
          this.reveal = 0;
          this.stare = 0;
          this.proximity = 0;
          this.seen = false;
          this.away = 0;
          events.push('vanish');
        }
      } else {
        const before = this.reveal;
        this.reveal = Math.max(0, Math.min(1, this.reveal + dt * (aiming ? .65 : -.45)));
        this.stare = watching ? this.stare + dt : 0;
        if (before === 0 && this.reveal > 0) events.push('reveal');
        if (this.stare >= 4) {
          this.phase = this.random() < .5 ? 'approach' : 'flee';
          this.timer = this.phase === 'approach' ? 1.1 : .65;
          events.push(this.phase);
        }
      }
    } else {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'waiting';
        this.timer = 4 + this.random() * 4;
        this.reveal = 0;
        this.stare = 0;
        this.proximity = 0;
        this.seen = false;
        this.away = 0;
        this.choosePosition();
        events.push('vanish');
      }
    }
    return events;
  }

  torchOff() {
    if (!this.active || !['glimpse', 'lurking'].includes(this.phase) || (!this.seen && this.reveal === 0)) return false;
    this.proximity = 1;
    this.reveal = 0;
    this.stare = 0;
    this.phase = 'lurking';
    this.choosePosition();
    return true;
  }
}
