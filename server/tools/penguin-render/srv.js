// serves the render page and saves the pictures it posts
const http=require('http'),fs=require('fs'),path=require('path');
http.createServer((q,r)=>{ if(q.method==='POST'){const c=[];q.on('data',d=>c.push(d));q.on('end',()=>{fs.writeFileSync(path.join(__dirname,path.basename(q.url)),Buffer.concat(c));r.end('ok')});return}
 r.setHeader('content-type','text/html');r.setHeader('cache-control','no-store');r.end(fs.readFileSync(path.join(__dirname,'penguin.html')))}).listen(3105,'127.0.0.1');
