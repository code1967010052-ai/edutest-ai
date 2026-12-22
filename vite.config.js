import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import me from './api/listening/me.js'
import start from './api/listening/start.js'
import chunk from './api/listening/chunk.js'
import audio from './api/listening/audio.js'

// Run the same server-only handlers as Vercel. Never expose credentials via define.
function listeningApi(){
  const routes=new Map(Object.entries({me,start,chunk,audio}))
  return {
    name:'edutest-listening-dev',
    apply:'serve',
    configureServer(server){
      const env=loadEnv(server.config.mode,server.config.envDir,'')
      for(const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GOOGLE_DRIVE_FOLDER_ID','FIREBASE_SERVICE_ACCOUNT_JSON']){
        if(env[key])process.env[key]??=env[key]
      }
      server.middlewares.use('/api/listening',async(req,res,next)=>{
        const url=new URL(req.url,'http://localhost')
        const handler=routes.get(url.pathname.slice(1))
        if(!handler)return next()
        res.status=n=>{res.statusCode=n;return res}
        res.json=data=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data))}
        if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host||'') ||
          (req.headers.origin && req.headers.origin!=='http://'+req.headers.host && req.headers.origin!=='https://'+req.headers.host))
          return res.status(403).json({error:'Chỉ dùng API cục bộ cùng nguồn.'})
        req.query=Object.fromEntries(url.searchParams)
        try{
          if(req.method==='POST'){
            const parts=[]
            let size=0
            for await(const part of req){
              size+=part.length
              if(size>65536)return res.status(413).json({error:'Dữ liệu quá lớn.'})
              parts.push(part)
            }
            req.body=Buffer.concat(parts).toString('utf8')
          }
          await handler(req,res)
        }catch{
          if(!res.headersSent)res.status(500).json({error:'Không thể xử lý yêu cầu âm thanh.'})
        }
      })
    }
  }
}

export default defineConfig({plugins:[react(),listeningApi()]})
