export function tickCrossColors(isCross, selected) {
  const fill = isCross
    ? 'bg-red-700 text-white border-red-800'
    : 'bg-emerald-100 text-emerald-950 border-emerald-300';
  const ring = isCross ? ' ring-red-900' : ' ring-emerald-950';
  return fill + (selected ? ' ring-2 ring-offset-2' + ring : '');
}
