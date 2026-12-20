import { problem } from './drive.js';

// Only new uploads consume tokens. Chunk retries and playback are unaffected.
const limits = [
  { key: uid => 'burst_user_' + uid, capacity: 10, refillMs: 5000 },
  { key: () => 'burst_system', capacity: 120, refillMs: 500 },
];

export async function reserveUpload({ db, uid, unlimited }) {
  const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0,10);
  const daily = unlimited ? null : db.doc('edutest_listening_quotas/self_' + uid + '_' + day);
  const refs = limits.map(limit => db.doc('edutest_listening_quotas/' + limit.key(uid)));
  await db.runTransaction(async tx => {
    const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
    const count = daily ? (await tx.get(daily)).data()?.count ?? 0 : 0;
    if (count >= 15) throw problem(429, 'Tài khoản tự đăng ký đã dùng 15 lượt tải hôm nay (giờ Việt Nam).');
    const now = Date.now();
    const next = limits.map(({capacity, refillMs}, index) => {
      const state = snapshots[index].data();
      const elapsed = Math.max(0, now - (state?.at ?? now));
      const available = Math.min(capacity, (state?.tokens ?? capacity) + elapsed / refillMs);
      if (available < 1) {
        const error = problem(429, 'Có quá nhiều lượt tải cùng lúc. Vui lòng thử lại sau vài giây.');
        error.retryAfter = Math.ceil((1 - available) * refillMs / 1000);
        throw error;
      }
      return { at: now, tokens: available - 1 };
    });
    if (daily) tx.set(daily, {count: count + 1});
    refs.forEach((ref, index) => tx.set(ref, next[index]));
  });
  // Refund a failed Drive initiation. An abandoned session still counts once.
  return async () => {
    if (!daily) return;
    await db.runTransaction(async tx => {
      const count = (await tx.get(daily)).data()?.count ?? 0;
      if (count > 0) tx.set(daily,{count:count-1});
    });
  };
}
