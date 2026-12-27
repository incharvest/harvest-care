/* 画面の見た目の検査（2026-12-28 作成）
 * 全ページをいろいろな画面幅で開き、次の点を探して一覧にする。公開の前に手で実行する。
 *   CLIP=文字が切れている  INVIS/LOWC=背景に埋もれて読みにくい文字  COVER=ボタンに何か重なっている
 *   OUT=ボタンや入力欄が画面の外  HSCROLL=横に動いてしまう  SMALL=13px未満の文字（丸い飾りとロゴの小文字は対象外と考えてよい）
 * 使い方：python3 -m http.server 8811 --bind 127.0.0.1 &  を動かしてから
 *   NODE_PATH=$(npm root -g) node .github/scripts/check-layout.js http://127.0.0.1:8811/ 320,360,390,430,768,1024,1280 結果.txt
 * 注意：文字と写真の重なり・開いたメニューの中は分からない。画面の写真も必ず目で見ること。
 */
const {chromium}=require('playwright');
const B=process.argv[2]||'http://127.0.0.1:8811/';const W=(process.argv[3]||'320,360,390,430,768,1280').split(',').map(Number);
const P=(process.argv[5]||'index.html,dayservice.html,resthome.html,caremanager.html,recruit.html,thanks.html').split(',');
const f=()=>{
 const out=[];const vw=document.documentElement.clientWidth;
 const parse=c=>{const m=c.match(/[\d.]+/g);return m?m.map(Number):[0,0,0,0]};
 const lum=([r,g,b])=>{const h=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*h(r)+.7152*h(g)+.0722*h(b)};
 const mix=(a,b,t)=>a.map((v,i)=>v*t+b[i]*(1-t));
 const name=e=>e.tagName.toLowerCase()+(typeof e.className=='string'&&e.className?'.'+e.className.trim().split(/\s+/).slice(0,2).join('.'):'');
 const shown=e=>{for(let p=e;p;p=p.parentElement){const s=getComputedStyle(p);if(s.display=='none'||s.visibility=='hidden')return false}return true};
 const tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);const seen=new Set();let n;
 while(n=tw.nextNode()){const t=n.nodeValue.trim();const e=n.parentElement;if(!t||!e||/SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE/.test(e.tagName)||!shown(e))continue;
  if(e.closest('[aria-hidden=true]')&&!e.closest('header'))continue;
  const r=document.createRange();r.selectNodeContents(n);const rs=[...r.getClientRects()].filter(x=>x.width>1&&x.height>1);if(!rs.length)continue;
  const L=Math.min(...rs.map(x=>x.left)),R=Math.max(...rs.map(x=>x.right));
  const s=getComputedStyle(e);
  // offcanvas/scroller
  let clip=false,scroller=false,off=false;for(let p=e;p&&p!=document.body;p=p.parentElement){const q=getComputedStyle(p),b=p.getBoundingClientRect();if((q.position=='fixed')&&(b.left>=vw-2||b.right<=2))off=true;if(/hidden|clip|auto|scroll/.test(q.overflowX)&&b.width>1){if(/auto|scroll/.test(q.overflowX)&&p.scrollWidth>p.clientWidth+1){scroller=true}
    if(L<b.left-1||R>b.right+1)clip=true}}
  if(off)continue;
  if((L<-1||R>vw+1||clip)&&!scroller&&e.getBoundingClientRect().height>1&&!/skip/.test(e.className))out.push(['CLIP',name(e),t.slice(0,24),Math.round(L),Math.round(R)]);
  // contrast
  let a=1;for(let p=e;p;p=p.parentElement)a*=+getComputedStyle(p).opacity>0.02?+getComputedStyle(p).opacity:1;
  const st=[];let img=false,grad=null;for(let p=e;p;p=p.parentElement){const q=getComputedStyle(p);if(q.backgroundImage!='none'){if(/url\(/.test(q.backgroundImage)&&!/svg/.test(q.backgroundImage)){img=true;break}const cs=q.backgroundImage.match(/rgba?\([^)]+\)/g);if(cs){const c=parse(cs[0]);if((c[3]??1)>.9){st.push(c.slice(0,3).concat(1));break}}}
    const c=parse(q.backgroundColor);if((c[3]??1)>0){st.push([c[0],c[1],c[2],c[3]??1]);if((c[3]??1)>=.99)break}}
  if(!img&&!(s.webkitTextFillColor=='rgba(0, 0, 0, 0)')){let bg=[255,255,255];for(const c of st.reverse())bg=mix(c.slice(0,3),bg,c[3]);const fc=parse(e.namespaceURI.includes('svg')?s.fill:s.webkitTextFillColor&&s.webkitTextFillColor!=s.color?s.webkitTextFillColor:s.color);const fg=mix(fc.slice(0,3),bg,(fc[3]??1)*a);
   const l1=lum(fg),l2=lum(bg);const cr=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);const fs=parseFloat(s.fontSize);const big=fs>=24||(fs>=18.6&&+s.fontWeight>=700);
   const need=big?3:4.5;if(cr<need)out.push([cr<2?'INVIS':'LOWC',name(e),t.slice(0,24),cr.toFixed(2),fs])}
  const ctm=e.namespaceURI.includes('svg')&&e.getScreenCTM?e.getScreenCTM().a:1;const fs=parseFloat(s.fontSize)*ctm;if(fs<13&&ctm==1||fs<6.5)out.push(['SMALL',name(e),t.slice(0,24),fs]);
 }
 // tap overlap
 for(const e of document.querySelectorAll('a,button')){if(!shown(e))continue;const b=e.getBoundingClientRect();if(b.width<20||b.height<10||b.left>=vw||b.right<=0)continue;const y=b.top+scrollY;window.scrollTo(0,Math.max(0,y-300));const c=e.getBoundingClientRect();
  for(const [fx,fy] of [[.12,.5],[.5,.5],[.85,.35],[.93,.5]]){const x=c.left+c.width*fx,yy=c.top+c.height*fy;if(x<0||x>vw||yy<0||yy>innerHeight)continue;const h=document.elementsFromPoint(x,yy);const i=h.findIndex(k=>k==e||e.contains(k));const cov=h.slice(0,i<0?h.length:i).filter(k=>!k.contains(e));if(cov.length&&!getComputedStyle(cov[0]).position.includes('fixed')&&!cov[0].closest('header,nav')){out.push(['COVER',name(e),e.innerText.trim().slice(0,20),name(cov[0])]);break}}}
 // hamburger lines
 for(const e of document.querySelectorAll('header button, header [class*=burger], header [class*=toggle], nav [class*=toggle]')){if(shown(e)&&e.getBoundingClientRect().width){const r=e.getBoundingClientRect();out.push(['MENU',name(e),[...e.querySelectorAll('span')].slice(0,1).map(x=>getComputedStyle(x).backgroundColor).join()+' '+getComputedStyle(e).color,Math.round(r.left)+'-'+Math.round(r.right)])}}
 for(const e of document.querySelectorAll('header a,header button,main a,main button,input,select,textarea')){if(!shown(e)||e.closest('.form-hp,[aria-hidden=true],.skip-link'))continue;const r=e.getBoundingClientRect();if(r.width>1&&r.height>1&&(r.right>vw+1||r.left<-1))out.push(['OUT',name(e),e.innerText.trim().slice(0,16),Math.round(r.left)+'-'+Math.round(r.right)])}
 if(document.documentElement.scrollWidth>vw+1)out.push(['HSCROLL','html','',document.documentElement.scrollWidth]);
 return out};
(async()=>{const b=await chromium.launch();const jobs=P.flatMap(p=>W.map(w=>[p,w]));const res={};
 const work=async()=>{while(jobs.length){const [p,w]=jobs.shift();const c=await b.newContext({viewport:{width:w,height:844},isMobile:w<800,hasTouch:w<800,reducedMotion:'reduce'});const g=await c.newPage();await g.route(/google\.com|maps/,r=>r.abort());await g.goto(B+p,{waitUntil:'load',timeout:30000});
  const h=await g.evaluate(()=>document.documentElement.scrollHeight);for(let y=0;y<h;y+=900){await g.evaluate(y=>scrollTo({top:y,behavior:'instant'}),y);await g.waitForTimeout(25)}await g.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await g.waitForTimeout(900);
  res[p+'@'+w]=await g.evaluate(f0=>(0,eval)('('+f0+')')(),f.toString());await c.close()}};
 await Promise.all(Array.from({length:6},work));
 const agg={};for(const [k,v] of Object.entries(res)){const [p,w]=k.split('@');for(const r of v){const id=[p,r[0],r[1],r[2]].join(' | ');(agg[id]??=[]).push(w+':'+r.slice(3).join('/'))}}
 const cnt={};for(const id of Object.keys(agg)){const t=id.split(' | ');cnt[t[0]+' '+t[1]]=(cnt[t[0]+' '+t[1]]||0)+1}
 require('fs').writeFileSync(process.argv[4]||'audit.txt',Object.entries(agg).map(([k,v])=>k+'  => '+v.sort((a,b)=>parseInt(a)-parseInt(b)).join(' ')).sort().join('\n'));console.log(cnt);await b.close()})()
