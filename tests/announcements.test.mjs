import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingReminders,reminderSpeech} from '../src/studentAccess.js';

test('Remind newest once, urgent by deadline, then other unfinished tasks',()=>{
  const now=Date.parse('2026-12-10');
  const task=(day,hours)=>({canStart:true,a:{createdAt:'2026-12-0'+day,examTitle:'Đề '+day},due:now+hours*3600000});
  const rows=[task(1,48),task(2,3),task(3,1),task(4,12),{...task(5,1),latest:{}},
    {...task(6,1),canStart:false},task(7,-1)];
  const pending=pendingReminders(rows,now);
  assert.deepEqual(pending.map(r=>r.a.examTitle),['Đề 4','Đề 3','Đề 2','Đề 1']);
  const speech=reminderSpeech(pending,now);
  assert.match(speech,/Đề 4.*12 giờ.*Đề 3.*1 giờ.*Đề 2.*3 giờ.*Đề 1/);
  assert.equal(speech.split('Đề 4').length,2);
  assert.equal(reminderSpeech([],now),'');
  assert.match(reminderSpeech([...pending,task(8,72)],now),/Còn 1 bài nữa/);
});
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
