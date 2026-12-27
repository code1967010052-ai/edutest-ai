import test from 'node:test';
import assert from 'node:assert/strict';
import {speakAiVoice,stopAnnouncement,vietnameseVoice} from '../src/announcements.js';

test('Wait for a Vietnamese voice, prefer the female voice and stop when listening starts',()=>{
  const english={name:'English Female',lang:'en-US'};
  const male={name:'Microsoft Nam Minh',lang:'vi-VN'};
  const female={name:'Microsoft Hoài My',lang:'vi-VN'};
  assert.equal(vietnameseVoice([english,male]),undefined);
  let voices=[english],changed,cancelled=0;
  const spoken=[];
  globalThis.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};
  globalThis.window={speechSynthesis:{
    getVoices:()=>voices,addEventListener:(_,fn)=>{changed=fn},removeEventListener:()=>{},
    speak:s=>spoken.push(s),cancel:()=>cancelled++
  }};
  try{
    speakAiVoice('Chào em');
    assert.equal(spoken.length,0);
    voices=[english,male,female];
    changed();
    assert.equal(spoken.length,1);
    assert.equal(spoken[0].voice,female);
    assert.equal(spoken[0].volume,1);
    stopAnnouncement();
    assert.equal(cancelled,1);
    speakAiVoice('Chào thầy cô',false);
    assert.equal(spoken.length,1);
  }finally{
    stopAnnouncement();
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  }
});
