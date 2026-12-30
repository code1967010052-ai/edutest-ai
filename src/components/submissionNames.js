const vietnameseNames = new Intl.Collator('vi', { sensitivity: 'base' });

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
}

export function matchesSubmissionName(submission, query) {
  const term = normalize(query);
  return normalize(submission.studentName).includes(term) || normalize(submission.studentCode).includes(term);
}

export function compareSubmissionNames(a, b, order) {
  const nameA = String(a.studentName || '').trim();
  const nameB = String(b.studentName || '').trim();
  if (!nameA || !nameB) return Number(!nameA) - Number(!nameB);
  return vietnameseNames.compare(nameA, nameB) * (order === 'za' ? -1 : 1);
}
