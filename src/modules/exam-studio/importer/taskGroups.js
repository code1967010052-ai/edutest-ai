export function taskChoices(doc) {
  return doc.sections.flatMap(section => section.tasks.flatMap(task => {
    const pictures = task.questions.filter(question => question.type === 'listen_tick_cross');
    return task.questions.flatMap(question => {
      if (pictures.includes(question)) {
        return question === pictures[0] ? [{ task, questions: pictures }] : [];
      }
      return [{ task, questions: [question] }];
    });
  }));
}

export function ungroupTask(doc, sectionId, taskId) {
  return {
    ...doc,
    sections: doc.sections.map(section => section.id !== sectionId ? section : {
      ...section,
      tasks: section.tasks.flatMap(task => {
        if (task.id !== taskId) return [task];
        // Keep shared passages, examples and audio with the questions.
        return task.questions.length ? [{ ...task, ungrouped: true }] : [];
      }),
    }),
  };
}

function sharedContext(section, task) {
  const { id, title, instruction, passage, contentOrder, example, audioUrl, audioName, maxPlays, allowSeek } = task;
  const sectionAudio = section.audioUrl ? {
    id: section.id, audioUrl: section.audioUrl, audioName: section.audioName,
    maxPlays: section.maxPlays ?? 0, allowSeek: section.allowSeek !== false,
  } : null;
  return Object.fromEntries(Object.entries({
    id, title, instruction, passage, contentOrder, example, audioUrl, audioName, maxPlays, allowSeek, sectionAudio,
  }).filter(([, value]) => value !== undefined));
}

export function groupQuestions(doc, selectedIds, group) {
  const selected = new Set(selectedIds);
  const sources = doc.sections.flatMap(section => section.tasks
    .filter(task => task.questions.some(question => selected.has(question.id)))
    .map(task => ({ section, task })));
  if (!sources.length) return doc;

  const singleSource = sources.length === 1;
  const first = sources[0].task;
  const questions = sources.flatMap(({ section, task }) => task.questions
    .filter(question => selected.has(question.id))
    .map(question => singleSource ? question : {
      ...question,
      inheritedTask: question.inheritedTask || sharedContext(section, task),
    }));
  const grouped = singleSource
    ? { ...first, ...group, instruction: first.instruction, passage: first.passage, example: first.example ?? null,
        taskType: first.taskType, isListening: first.isListening, mediaIds: first.mediaIds || [], ungrouped: false, questions }
    : { ...group, questions };

  return {
    ...doc,
    sections: doc.sections.map(section => ({
      ...section,
      tasks: section.tasks.flatMap(task => {
        if (task === first) {
          const position = task.questions.findIndex(question => selected.has(question.id));
          const before = task.questions.slice(0, position);
          const after = task.questions.slice(position).filter(question => !selected.has(question.id));
          return [
            ...(before.length ? [{ ...task, questions: before }] : []),
            grouped,
            ...(after.length ? [{ ...task, id: before.length ? crypto.randomUUID() : task.id, questions: after }] : []),
          ];
        }
        const remaining = task.questions.filter(question => !selected.has(question.id));
        if (remaining.length === task.questions.length) return [task];
        return remaining.length ? [{ ...task, questions: remaining }] : [];
      }),
    })),
  };
}
