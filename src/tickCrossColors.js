export function tickCrossColors(isCross, selected) {
  const fill = isCross
    ? 'bg-emerald-800 text-white border-emerald-900'
    : 'bg-emerald-100 text-emerald-950 border-emerald-300';
  return fill + (selected ? ' ring-2 ring-emerald-950 ring-offset-2' : '');
}
