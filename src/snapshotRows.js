// Keep object references for unchanged Firestore rows, including after moves.
export function snapshotRows(setRows) {
  let rows;
  const decode = d => ({id:d.id,...d.data()});
  return snap => {
    if (!rows || !snap.docChanges) rows = snap.docs.map(decode);
    else {
      const changes = snap.docChanges();
      if (!changes.length) return;
      rows = rows.slice();
      for (const {oldIndex,newIndex,doc} of changes) {
        if (oldIndex >= 0) rows.splice(oldIndex,1);
        if (newIndex >= 0) rows.splice(newIndex,0,decode(doc));
      }
    }
    setRows(rows);
  };
}
