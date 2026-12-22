const $=(q,r=document)=>r.querySelector(q),$$=(q,r=document)=>[...r.querySelectorAll(q)];
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,film=$('#film'),txt=$('#txt'),num=$('#num'),nx=$('#nx');
let cur=-1,playing=false,tick=0;
// ── 搭好每一幕 ──
S.forEach((s,i)=>{const e=document.createElement('section');e.id=s.id;e.className=s.pos;e.innerHTML=s.html;e.inert=true;txt.append(e);s.el=e});
$('#rl').innerHTML=REF.map(([t,...u])=>`<li>${t}${u.map(x=>`<a href="https://${x}" target="_blank" rel="noopener">${x.length>74?x.slice(0,72)+'…':x}</a>`).join('')}</li>`).join('');
$('#days').textContent=Math.max(0,Math.ceil((new Date(2030,0,1)-new Date())/864e5)).toLocaleString('en-US');
const yrs=Math.max(0,2030-new Date().getFullYear());
[['爸爸',60],['妈妈',58],['孩子',30]].forEach(([n,v],i)=>{const d=document.createElement('div');d.innerHTML=`<label for="a${i}">${n}现在</label><div class="n"><button type="button" aria-label="${n}减一岁">−</button><input id="a${i}" type="number" min="0" max="120" value="${v}"><button type="button" aria-label="${n}加一岁">+</button></div><output></output><small>2030 年时的岁数</small>`;
 const inp=$('input',d),up=()=>{const x=inp.value===''?NaN:Math.min(120,Math.max(0,Math.round(+inp.value)));$('output',d).textContent=isNaN(x)?'—':x+yrs};
 inp.addEventListener('input',up);$$('button',d).forEach((b,k)=>b.addEventListener('click',()=>{inp.value=Math.min(120,Math.max(0,(+inp.value||0)+(k?1:-1)));up()}));up();$('#ages').append(d)});
// ── 影片：两个播放器轮流，提前装好下一段 ──
const V=$$('video',film);let vi=0;const url={};
const blob=k=>url[k]??=(()=>{const b=atob($('#v-'+k)?.textContent.trim()||''),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.length?URL.createObjectURL(new Blob([a],{type:'video/mp4'})):''})();
function load(v,k){if(v.dataset.k===k)return;v.dataset.k=k;const u=blob(k);if(u){v.src=u;v.load()}else v.removeAttribute('src')}
function preload(i){const n=S[i];if(n?.clip)load(V[1-vi],n.clip)}
const still=k=>{$$('img',film).forEach(m=>m.classList.toggle('on',m.id=='s-'+k))};
// ── 数米：跟着影片时间走 ──
const T=[.9];for(let k=0;k<17;k++)T.push(T[k]+Math.max(.29,.8*.875**k));
const fmt=n=>n<1e4?Math.round(n).toLocaleString('en-US'):n<1e8?Math.round(n/1e4)+' 万':(n/1e8).toFixed(1).replace('.0','')+' 亿';
function count(id,v){const t=v.currentTime,d=v.duration||1;
 if(id=='open'){let k=-1;while(k<17&&t>=T[k+1])k++;num.className=k>=0?'on':'';if(k>=0){$('b',num).textContent=(2**k).toLocaleString('en-US');$('span',num).textContent=k<2?'这是米。每一次，都翻一倍。':k<9?'才翻了 '+k+' 次。接着看……':k<17?'开头很慢，后来快得吓一跳。':'翻 17 次，十三万粒。'}}
 if(id=='room'){const u=Math.min(1,t/d*84/72),y=2026.9+4*u;num.className='r on';$('b',num).textContent=fmt(97200*4096**u)+'粒';$('span',num).textContent=`如果速度不变：${Math.min(2030,Math.floor(y))} 年`}}
function settle(i){ // 影片走完，定格成清晰大图，再出文字
 if(cur!=i)return;const s=S[i];playing=false;cancelAnimationFrame(tick);still(s.still);num.className='';$('#veil').style.opacity=s.dim?[0,.8,.93][s.dim]:0;$('#side').className='sd-'+(s.pos.split(' ').find(c=>['right','left','top','wall'].includes(c))||'no');
 setTimeout(()=>{if(cur==i&&!playing){V.forEach(v=>v.classList.remove('on'));film.classList.add('live');film.classList.toggle('zoom',!/^t\d/.test(S[i+1]?.clip||''))}},s.clip?500:0);
 s.el.classList.add('on');s.el.inert=false;const q=$('.src');q.textContent=s.src;q.classList.toggle('on',!!s.src);nx.classList.toggle('on',s.id!='end'&&s.id!='refs');document.body.classList.toggle('end',s.id=='end');if(s.id=='refs')$('.scr').focus({preventScroll:true});$('#foot').className=['open','r1','r2','r3','r4','wide','room','moon'].includes(s.id)?'on':'';preload(i+1)}
function go(i,motion=true){if(i<0||i>=S.length||i==cur)return;const s=S[i],prev=cur;cur=i;cancelAnimationFrame(tick);V.forEach(v=>v.pause());
 S.forEach(x=>{x.el.classList.remove('on');x.el.inert=true});document.activeElement?.blur?.();$('.src').classList.remove('on');nx.classList.remove('on');num.className='';document.body.classList.remove('end');$('#pg').style.transform=`scaleX(${Math.min(1,i/(S.length-2))})`;film.classList.remove('live','zoom');
 if(!s.clip||!motion||calm){V.forEach(v=>v.classList.remove('on'));playing=false;return settle(i)}
 vi=1-vi;const v=V[vi],w=V[1-vi];load(v,s.clip);playing=true;$('#side').className='';$('#foot').className='';$('#veil').style.opacity=0;let done=false;const fin=()=>{if(!done){done=true;const h=v.currentTime>1&&{open:2200,room:1400}[s.id]||0;h?setTimeout(()=>{if(cur==i&&playing)settle(i)},h):settle(i)}};
 if(!v.getAttribute('src'))return fin();
 const start=()=>{if(cur!=i||done)return;v.classList.add('on');w.classList.remove('on');const f=()=>{if(cur!=i||done)return;count(s.id,v);tick=requestAnimationFrame(f)};f()};
 v.currentTime=0;v.onended=fin;v.onerror=fin;v.onplaying=start;v.play().catch(fin);setTimeout(()=>{if(cur==i&&!done&&v.currentTime<.05)fin()},4000)}
function next(){if(cur<0)return;if(playing){V[vi].pause();return settle(cur)}go(cur+1)}
function back(){go(cur-1,false)}
// ── 滚轮、触控板、键盘、触摸：一次只走一步 ──
let lock=0,acc=0,lw=0,mag=0;
addEventListener('wheel',e=>{if(S[cur]?.id=='refs'){const b=$('.scr');if(e.deltaY>0||b.scrollTop>0){lock=performance.now()+500;if(!e.target.closest('.scr'))b.scrollTop+=e.deltaY*(e.deltaMode?30:1);return}}
 e.preventDefault();const t=e.timeStamp,dy=e.deltaY*(e.deltaMode?30:1),m=Math.abs(dy),gap=t-lw>160;if(gap){acc=0;mag=0}const fresh=gap||m>mag*1.6+6;lw=t;mag=Math.max(m,mag*.92);if(performance.now()<lock||(lock&&!fresh))return;
 acc+=dy;if(Math.abs(acc)<24)return;const f=acc>0?next:back;acc=0;f();lock=performance.now()+900},{passive:false});
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const k=e.key,a=document.activeElement,rf=S[cur]?.id=='refs';if(rf&&(!['ArrowUp','PageUp','ArrowLeft','Home'].includes(k)||$('.scr').scrollTop>0))return;
 if(a?.type=='number'&&!['PageDown','PageUp'].includes(k))return;if((k==' '||k=='Enter')&&a?.tagName=='BUTTON')return;if(e.repeat)return e.preventDefault();
 if(['ArrowDown','ArrowRight','PageDown',' ','Enter'].includes(k)){e.preventDefault();next()}else if(['ArrowUp','ArrowLeft','PageUp'].includes(k)){e.preventDefault();back()}else if(k=='Home')go(0)});
let ty=null;addEventListener('touchstart',e=>{ty=e.target.closest('.scr')?null:e.touches[0].clientY},{passive:true});addEventListener('touchend',e=>{if(ty==null)return;const d=ty-e.changedTouches[0].clientY;if(Math.abs(d)>60)(d>0?next:back)()});
nx.addEventListener('click',next);$('#rf').addEventListener('click',()=>go(S.length-1,false));
$$('#fs,#fs1').forEach(b=>b.addEventListener('click',()=>{const d=document;d.fullscreenElement?d.exitFullscreen():d.documentElement.requestFullscreen?.().catch(()=>{});b.blur()}));
// ── 灯下的浮尘 ──
if(!calm){const c=$('#dust'),x=c.getContext('2d'),P=Array.from({length:46},()=>({x:Math.random(),y:Math.random(),z:.3+Math.random()**3*2.2,p:Math.random()*6.3,s:.2+Math.random()}));let W,H;const sz=()=>{W=c.width=innerWidth;H=c.height=innerHeight};sz();addEventListener('resize',sz);
 let o=0;const f=t=>{requestAnimationFrame(f);const show=film.classList.contains('live')&&!['moon','fusion','refs'].includes(S[cur]?.id);o+=((show?1:0)-o)*.03;x.clearRect(0,0,W,H);if(o<.02)return;t/=1e3;
  for(const p of P){const px=((p.x+t*.004*p.s+Math.sin(t*.13+p.p)*.02)%1)*W,py=((p.y+1-t*.003*p.s%1+Math.cos(t*.11+p.p)*.02)%1)*H,r=p.z*H/500;x.globalAlpha=o*(.13+.12*Math.sin(t*.6*p.s+p.p))/(.6+p.z*.5);x.fillStyle='#ffdcae';x.beginPath();x.arc(px,py,r,0,6.3);x.fill()}};requestAnimationFrame(f)}
// ── 页面更新时，记住填好的年龄和看到哪一幕 ──
const hot=window.claude?.hot,boot=d=>{(d?.a||[]).forEach((v,i)=>{const e=$('#a'+i);if(e){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}});const i=S.findIndex(x=>x.id==d?.at);go(i>0?i:0,i<=0)};
hot?.snapshot?.(()=>({at:S[cur]?.id,a:$$('#ages input').map(e=>e.value)}));
hot?.ready?hot.ready(boot):boot(hot?.data);
