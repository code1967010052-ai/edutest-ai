import React, {useRef,useState} from 'react';
import { Headphones, Pause, Play, Volume2 } from 'lucide-react';

let playing;
function exclusive(player) {
  if(playing && playing!==player) playing.pause();
  playing=player;
}

export function AudioPanel({node,scope,patch,upload,onBusy,expanded,compact=false}) {
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const last=useRef();
  async function send(file) {
    if (!file || busy) return;
    if (!/\.(mp3|m4a|wav|ogg)$/i.test(file.name) || !file.size || file.size>50*1024*1024) {
      setStatus('Chọn MP3, WAV, M4A hoặc OGG tối đa 50 MB.');return;
    }
    last.current=file;
    setBusy(true);onBusy(1);setStatus('Đang tải 0%');
    try {
      const audioUrl=await upload(file,n=>setStatus('Đang tải '+n+'%'));
      patch({audioUrl,audioName:file.name,audioBytes:file.size});
      last.current=null;setStatus('Tải thành công');
    } catch(e) {setStatus(e.message);}
    finally {setBusy(false);onBusy(-1);}
  }
  const url=node.audioUrl || '';
  const link=/^https?:\/\/|^\/api\/listening\/audio\?|^blob:/.test(url);

  const body = <>
    <fieldset disabled={busy} className="flex flex-wrap gap-2 items-center mt-2 min-w-0">
      <label className="cursor-pointer rounded-lg border border-dashed border-indigo-400 p-2.5 w-full text-center bg-white hover:bg-indigo-50/40"
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();send(e.dataTransfer.files[0]);}}>
        {url?'Thay file âm thanh':'Chọn hoặc kéo thả file'} · MP3, WAV, M4A, OGG ≤ 50 MB
        <input type="file" className="hidden" accept=".mp3,.m4a,.wav,.ogg" onChange={e=>{send(e.target.files[0]);e.target.value='';}}/>
      </label>
      <input className="w-full border rounded-lg p-1.5 bg-white" placeholder="Dán đường dẫn âm thanh HTTPS" value={url}
        onChange={e=>patch({audioUrl:e.target.value.trim(),audioName:'',audioBytes:0})}/>
      {url && <>{!!node.audioBytes && <span>{(node.audioBytes/1048576).toFixed(2)} MB</span>}
        <button className="text-red-700 font-semibold" type="button" onClick={()=>{patch({audioUrl:'',audioName:'',audioBytes:0});setStatus('');}}>Gỡ liên kết</button>
        {link ? <audio controls preload="none" className="w-full h-9" src={url} onPlay={e=>exclusive(e.currentTarget)}/> : 'Cần đường dẫn âm thanh hợp lệ.'}
      </>}
      <select className="p-1 rounded border border-indigo-200 bg-white" aria-label="Số lượt nghe" value={node.maxPlays ?? 0} onChange={e=>patch({maxPlays:Number(e.target.value)})}>
        {[0,1,2,3].map(n=><option key={n} value={n}>{n?n+' lượt':'Không giới hạn'}</option>)}
      </select>
      <label className="inline-flex items-center gap-1"><input type="checkbox" checked={node.allowSeek!==false} onChange={e=>patch({allowSeek:e.target.checked})}/> Cho tua</label>
    </fieldset>
    {status && <span role="status" className="block mt-1 text-[11px] font-medium">{status}</span>}
    {!busy && last.current && <button type="button" className="ml-2 font-bold underline" onClick={()=>send(last.current)}>Thử lại</button>}
  </>;

  // Chế độ điều khiển từ nút "Âm thanh" trên thanh tiêu đề câu hỏi (mặc định thu gọn, ẩn hoàn toàn cho đến khi bấm mở)
  if (typeof expanded === 'boolean') {
    return <div hidden={!expanded} className={expanded ? 'rounded-lg bg-indigo-50/80 border border-indigo-200 text-indigo-950 text-xs p-2.5' : 'hidden'}>
      <div className="font-semibold text-indigo-900">{url ? '♫ ' + (node.audioName || 'Đã gắn âm thanh') : 'Cấu hình âm thanh'} · {scope}</div>
      {body}
    </div>;
  }

  return <details className={`rounded-lg ${compact ? 'bg-indigo-50/70 border border-indigo-200/80 px-2.5 py-1.5' : 'bg-indigo-50 p-2'} text-indigo-950 text-xs`}>
    <summary className="font-semibold cursor-pointer select-none">{url?'♫ '+(node.audioName || 'Đã gắn âm thanh'):'+ Thêm âm thanh'} · {scope}</summary>
    {body}
  </details>;
}

function audioTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

export function ExamAudioPlayer({track,counts,setCounts}) {
  const audioRef = useRef(null);
  const started=useRef(false);
  const key=track.countKey||track.id;
  const count=counts[key] || 0;
  const capped=track.maxPlays>0 && count>=track.maxPlays;
  const [done,setDone]=useState(false);
  const [failed,setFailed]=useState(false);
  const [isPlaying,setIsPlaying]=useState(false);
  const [position,setPosition]=useState(0);
  const [duration,setDuration]=useState(0);
  const locked = capped && (!started.current || done);
  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || locked) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    try {
      setFailed(false);
      await audio.play();
    } catch (error) {
      if (error.name !== 'AbortError') setFailed(true);
    }
  }
  return <div className="exam-track">
    {track.scope && track.scope !== 'Câu' && <span className="exam-audio-scope">
      {track.scope === 'Task' ? 'Nghe cả nhóm' : track.scope === 'Section' ? 'Nghe cả phần' : track.scope}
    </span>}
    <button type="button" className="exam-listen-button" disabled={locked} onClick={togglePlayback}>
      {locked ? <Volume2 size={26} aria-hidden="true"/> : isPlaying
        ? <Pause size={26} fill="currentColor" aria-hidden="true"/>
        : <Play size={26} fill="currentColor" aria-hidden="true"/>}
      <span>{locked ? 'Đã hết lượt nghe' : isPlaying ? 'Tạm dừng' : 'Nghe bài'}</span>
    </button>
    {!locked && <div className="exam-audio-progress">
      {track.seek && duration > 0 ? <input type="range" aria-label="Vị trí phát bài nghe" min={0}
        max={duration} step="any" value={Math.min(position,duration)}
        onChange={event=>{
          const next=Number(event.currentTarget.value);
          audioRef.current.currentTime=next;
          setPosition(next);
        }}/> : <progress max={duration || 1} value={Math.min(position,duration)} aria-label="Tiến độ bài nghe"/>}
      <span>{audioTime(position)} / {duration ? audioTime(duration) : '–:––'}</span>
    </div>}
    {!locked && track.maxPlays > 0 && <span className="exam-listen-count"><Headphones size={17} aria-hidden="true"/>Còn {Math.max(0,track.maxPlays-count)}/{track.maxPlays} lượt nghe</span>}
    {!locked &&
      <audio ref={audioRef} preload="none" onError={()=>{setIsPlaying(false);setFailed(true)}} src={track.url}
        onPlay={e=>{exclusive(e.currentTarget);setIsPlaying(true)}}
        onPause={()=>setIsPlaying(false)}
        onPlaying={e=>{
          setFailed(false);
          if(started.current) return;
          if(capped){e.currentTarget.pause();return;}
          started.current=true;setDone(false);
          setCounts(prev=>({...prev,[key]:(prev[key]||0)+1}));
        }}
        onDurationChange={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}
        onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)}
        onEnded={()=>{started.current=false;setDone(true);setIsPlaying(false)}}/>}
    {failed && <p role="alert" className="w-full text-sm text-red-800">Không phát được âm thanh. Em kiểm tra kết nối rồi thử lại nhé.</p>}
  </div>;
}

export function StudioTracks({questions,index,counts,setCounts,shared=false,items=[]}) {
  const first=questions[index];
  if(!first.studioAudio?.length&&!items.some(item=>item.studioAudio?.length))return null;
  const header=first.groupId&&questions[index-1]?.groupId!==first.groupId;
  const seen=new Set(questions.slice(0,index).flatMap(q=>(q.studioAudio||[]).map(t=>t.id)));
  const tracks=(items.length?items:[first]).flatMap(q=>q.studioAudio||[]);
  return tracks.filter(a=>{
    if(seen.has(a.id))return false;
    seen.add(a.id);
    return Boolean(header&&['Task','Section','Toàn đề'].includes(a.scope))===shared;
  }).map(a=><ExamAudioPlayer key={a.id} track={a} counts={counts} setCounts={setCounts}/>);
}
