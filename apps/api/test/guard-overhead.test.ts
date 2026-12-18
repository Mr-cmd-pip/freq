import { expect, it } from 'vitest';
import { ProviderGuard } from '../src/reliability';

// Workers Free allows ~10 ms CPU per request, so the guard must cost next to nothing per provider call.
it('guard overhead: 5,000 guarded no-op calls cost microseconds each (ceiling asserted: 200 µs; measured about 2 µs)', async () => {
  const g = new ProviderGuard(); const n = 5000;
  await g.run('jamendo', 'warm', async () => 0);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) await g.run('jamendo', `k${i}`, async () => i);
  const per = ((performance.now() - t0) / n) * 1000;
  console.log(`guard overhead: ${per.toFixed(1)} µs per call`);
  expect(per).toBeLessThan(200);   // generous ceiling for CI noise; typical is a few µs
});
