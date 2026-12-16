import { sleep, type Process, type Sim } from './engine'

/** Processor cores shared by all running work: the more that runs, the slower each piece is. */
export class Cores {
  active = 0
  private epoch = 0

  constructor(
    private sim: Sim,
    public size: number,
  ) {}

  get busy() {
    return Math.min(this.size, this.active)
  }

  get waiting() {
    return Math.max(0, this.active - this.size)
  }

  /** Do `work` seconds of work, or give up once `limit` seconds have passed. */
  *run(work: number, limit: number, ended: (finished: boolean) => void): Process {
    const deadline = this.sim.now + limit
    const epoch = this.epoch
    let left = work
    this.active++
    while (left > 0.001 && this.sim.now < deadline && epoch === this.epoch) {
      const speed = Math.min(1, this.size / this.active)
      const slice = Math.min(0.25, left / speed)
      yield sleep(slice)
      left -= slice * speed
    }
    if (epoch !== this.epoch) return
    this.active--
    ended(left <= 0.001)
  }

  /** A restart: whatever was running is gone, and nobody hears back. */
  reset() {
    this.epoch++
    this.active = 0
  }
}
