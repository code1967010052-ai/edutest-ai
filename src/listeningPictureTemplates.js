export const LISTENING_PICTURE_TEMPLATES = {
  "number": {
    "title": "Nghe và đánh số tranh",
    "instruction": "Listen and number.",
    "labels": [
      "A",
      "B",
      "C",
      "D"
    ],
    "options": [
      "1",
      "2",
      "3",
      "4"
    ],
    "example": "0"
  },
  "tick": {
    "title": "Nghe và chọn ✓ hoặc ✗",
    "instruction": "Listen and tick (✓) or cross (✗).",
    "labels": [
      "1",
      "2",
      "3"
    ],
    "options": [
      "✓",
      "✗"
    ],
    "example": "✓"
  }
};
export function createListeningPictureQuestions(kind, makeQuestion) {
  const template = LISTENING_PICTURE_TEMPLATES[kind];
  const first = makeQuestion('mcq');
  const groupId = 'listening_' + first.id;
  return template.labels.map((label, index) => ({
    ...(index === 0 ? first : makeQuestion('mcq')),
    groupId,
    groupTitle: template.title,
    groupStem: template.instruction,
    listeningPictureKind: kind,
    ...(index === 0 ? { groupExample: template.example, groupExampleImage: '' } : {}),
    isListening: true,
    fixedOrder: true,
    questionRef: label,
    prompt: label + '.',
    options: [...template.options],
    optionImages: template.options.map(() => ''),
    answer: '',
    points: 0.25,
  }));
}
