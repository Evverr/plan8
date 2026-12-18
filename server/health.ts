import fs from 'node:fs';
import type { Health } from '../src/labs/accessTypes';

function limit(file:string) {
  try { return fs.readFileSync('/sys/fs/cgroup/' + file,'utf8').trim().split(/\s+/).map(Number); }
  catch { return []; }
}

export function healthLevel(cpu:number, memoryPercent:number, recent:number, surge:boolean):Health['level'] {
  if (surge || recent >= 10 || cpu >= 90 || memoryPercent >= 90) return 'red';
  if (recent || cpu >= 70 || memoryPercent >= 75) return 'yellow';
  return 'green';
}

export class ServerHealth {
  private sample = process.cpuUsage();
  private at = performance.now();
  private cpu = 0;
  private memoryLimit = limit('memory.max')[0] || undefined;
  private cores = (() => {
    const [quota,period] = limit('cpu.max');
    return quota > 0 && period > 0 ? quota/period : 1;
  })();
  report(recent:number, surge:boolean):Health {
    const now = performance.now();
    if (now-this.at >= 1000) {
      const sample = process.cpuUsage();
      const micros = sample.user + sample.system - this.sample.user - this.sample.system;
      this.cpu = Math.round(micros / ((now-this.at)*10*this.cores));
      this.at = now;
      this.sample = sample;
    }
    const memory = process.memoryUsage.rss();
    const memoryLimit = this.memoryLimit;
    return {cpu:this.cpu,memory,memoryLimit,uptime:Math.floor(process.uptime()),recent,
      level:healthLevel(this.cpu,memoryLimit ? memory*100/memoryLimit : 0,recent,surge)};
  }
}
