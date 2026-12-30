import test from 'node:test';
import assert from 'node:assert/strict';
import { fromQuestions, prepareStudioPublication, unpackStudio } from '../src/modules/exam-studio/importer/studioModel.js';
import { expandReadingBlanks, removeReadingBlank } from '../src/modules/exam-studio/importer/reading.js';
import { prepareAttempt } from '../src/modules/exam-studio/publishing.js';

test('a collapsed reading question expands to independently scored blanks and survives publication', async () => {
  const doc = fromQuestions([{type:'short', prompt:'', answer:'Japan', points:1.25}], {
    title:'Reading', subject:'English', grade:'3', duration:20,
  });
  const [section] = doc.sections;
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  doc.mediaMap.passage = {id:'passage', dataUrl:image};
  const passage = 'I am from (1) ___. I study in a (2) …… with (3) ___.';
  const expanded = expandReadingBlanks({
    ...section.tasks[0], passage, readingMode:'blanks',
    readingMediaId:'passage', readingInput:'bank', readingWords:'Japan\nschool\nfriends\nJapan',
  });
  assert.deepEqual(expanded.questions.map(q=>[q.readingSlot,q.points]), [[1,.42],[2,.42],[3,.41]]);
  assert.equal(expanded.questions[0].answer, 'Japan');
  assert.equal(removeReadingBlank(passage, 2), 'I am from (1) ___. I study in a  with (3) ___.');
  expanded.questions[1].answer = 'school';
  expanded.questions[2].answer = 'friends';
  section.tasks[0] = expanded;
  const published = await prepareStudioPublication(doc);
  assert.equal(published.totalScore, 1.25);
  assert.deepEqual(published.questions[0].studioReading, {
    mode:'blanks', text:passage, imageUrl:image, words:['Japan','school','friends'],
  });
  assert.equal(published.questions.filter(q=>q.studioReading).length, 1);
  assert.deepEqual(prepareAttempt(published.questions,{shuffleQuestions:true},'reading').map(q=>q.readingSlot), [1,2,3]);
  const reopened = unpackStudio(published);
  assert.equal(reopened.mediaMap.passage.dataUrl, image);
  assert.deepEqual(reopened.sections[0].tasks[0].questions.map(q=>q.answer), ['Japan','school','friends']);
});
