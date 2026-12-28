const $=id=>document.getElementById(id);
const state={price:null,balance:100,initial:100,open:null,trades:[],m1:[],m15:[],lastMinute:null,lastSignal:"",lastTick:0,settings:{sl:20,tp:60,lot:.01,value:1}};
const fmt=n=>Number(n).toFixed(2), dirText=d=>d==="LONG"?"خرید":"فروش";
function load(){try{const x=JSON.parse(localStorage.getItem("gslab")||"{}");if(x.balance!=null)state.balance=x.balance;if(x.trades)state.trades=x.trades;if(x.open)state.open=x.open;if(x.settings)state.settings=x.settings;}catch{};for(const k of ["sl","tp","lot","value"])$(k).value=state.settings[k];render()}
function save(){state.settings={sl:+$("sl").value,tp:+$("tp").value,lot:+$("lot").value,value:+$("value").value};persist()}
function persist(){localStorage.setItem("gslab",JSON.stringify({balance:state.balance,trades:state.trades,open:state.open,settings:state.settings}))}
function render(){
 $("price").textContent=state.price?fmt(state.price):"—";$("balance").textContent="$"+fmt(state.balance);
 $("openTrade").textContent=state.open?dirText(state.open.dir):"—";
 $("openMeta").textContent=state.open?`ورود ${fmt(state.open.entry)} · SL ${fmt(state.open.sl)} · TP ${fmt(state.open.tp)}`:"فقط شبیه‌سازی";
 const closed=state.trades.filter(t=>t.exit!=null),wins=closed.filter(t=>t.pnl>0).length;
 $("winrate").textContent=closed.length?Math.round(wins/closed.length*100)+"%":"—";
 $("counts").textContent=`${closed.length} بسته · ${wins} برد`;
 $("summary").textContent=`${closed.length} معامله بسته | سود/زیان: $${fmt(closed.reduce((a,t)=>a+t.pnl,0))}`;
 $("trades").innerHTML=state.trades.slice().reverse().map(t=>`<tr><td>${new Date(t.time).toLocaleString("fa-IR")}</td><td class="${t.dir==="LONG"?"green":"red"}">${dirText(t.dir)}</td><td>${fmt(t.entry)}</td><td>${t.exit==null?"باز":fmt(t.exit)}</td><td>${t.reason||"باز"}</td><td class="${(t.pnl||0)>=0?"green":"red"}">${t.exit==null?"—":(t.pnl>=0?"+":"")+fmt(t.pnl)}</td></tr>`).join("")||'<tr><td colspan="6">بدون معامله</td></tr>';
}
function addMinute(price,ts){
 const minute=Math.floor(ts/60000)*60000;
 let c=state.m1[state.m1.length-1];
 if(!c||c.time!==minute){if(c)onClosedMinute(c);state.m1.push(c={time:minute,o:price,h:price,l:price,c:price});if(state.m1.length>2000)state.m1.shift();}
 else{c.h=Math.max(c.h,price);c.l=Math.min(c.l,price);c.c=price}
 // Build M15 from closed M1 bars
 const m15time=Math.floor(minute/900000)*900000;
 let q=state.m15[state.m15.length-1];
 if(!q||q.time!==m15time){state.m15.push(q={time:m15time,o:price,h:price,l:price,c:price});if(state.m15.length>500)state.m15.shift();}
 else{q.h=Math.max(q.h,price);q.l=Math.min(q.l,price);q.c=price}
 checkExit(price);
}
function rma(vals,len){let out=[],prev=null;for(let i=0;i<vals.length;i++){if(i===len-1){prev=vals.slice(0,len).reduce((a,b)=>a+b,0)/len;out[i]=prev}else if(i>=len){prev=(prev*(len-1)+vals[i])/len;out[i]=prev}else out[i]=null}return out}
function atr(candles,len=14){let tr=[];for(let i=0;i<candles.length;i++){let c=candles[i],p=candles[i-1];tr.push(i?Math.max(c.h-c.l,Math.abs(c.h-p.c),Math.abs(c.l-p.c)):c.h-c.l)}return rma(tr,len)}
function hema(candles){let alpha=2/21,gamma=2/21,hs=[],bs=[],colors=[],prevColor=0,atrv=atr(candles,14);
 for(let i=0;i<candles.length;i++){let src=(candles[i].h+candles[i].l)/2,prevH=hs[i-1]??src,prevB=bs[i-1]??0;hs[i]=(1-alpha)*(prevH+prevB)+alpha*src;bs[i]=(1-gamma)*prevB+gamma*(hs[i]-(hs[i-1]??hs[i]));let change=hs[i]-(hs[i-1]??hs[i]);let neutral=(atrv[i]??0)*.04;let col=Math.abs(change)<neutral?prevColor:(change>0?1:-1);colors[i]=col;if(col!==0)prevColor=col}
 return {h:hs,color:colors,atr:atrv};}
function algoDirection(candles){
 const mid=candles.map(c=>(c.h+c.l)/2),sma=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((x,y)=>x+y,0)/n);
 let a=sma(mid,5),b=sma(mid,34),osc=mid.map((_,i)=>a[i]==null||b[i]==null?null:a[i]-b[i]);
 let ch=osc.map((v,i)=>v==null||i===0||osc[i-1]==null?null:v-osc[i-1]);
 let rise=ch.map(v=>v==null?0:Math.max(v,0)),fall=ch.map(v=>v==null?0:Math.max(-v,0));
 let rr=rma(rise,20),ff=rma(fall,20),last=osc.length-1;
 if(last<1||rr[last]==null||ff[last]==null)return 0;
 let custom=ff[last]===0?100:rr[last]===0?0:100-100/(1+rr[last]/ff[last]);
 return custom-50>0?1:-1;
}
function onClosedMinute(c){
 const m1=state.m1.filter(x=>x.time<=c.time),m15=state.m15.filter(x=>x.time+900000<=c.time+60000);
 const h1=hema(m1),h15=hema(m15),i1=m1.length-1,i15=m15.length-1;
 const d1=h1.color[i1]||0,d15=i15>=0?(h15.color[i15]||0):0,ad=algoDirection(m1);
 $("m1hema").textContent=d1===1?"صعودی":d1===-1?"نزولی":"خنثی";$("m1hema").className="pill "+(d1===1?"green":d1===-1?"red":"");
 $("m15").textContent=m15.length<35?"نیاز به حداقل ۳۵ کندل":d15===1?"صعودی":d15===-1?"نزولی":"خنثی";
 $("algo").textContent=ad===1?"صعودی":ad===-1?"نزولی":"در انتظار داده";$("algo").className="pill "+(ad===1?"green":ad===-1?"red":"");
 if(m15.length<35||m1.length<60)return;
 // HEMA reversal in M15 establishes bias; M1 HEMA and AlgoAlpha must agree.
 const prev15=h15.color[i15-1]||0,cur15=h15.color[i15]||0;
 const newBias=(cur15!==0&&cur15!==prev15)?cur15:cur15;
 const m1dir=d1;
 const dir=(newBias===1&&m1dir===1&&ad===1)?"LONG":(newBias===-1&&m1dir===-1&&ad===-1)?"SHORT":null;
 if(dir&&dir!==state.lastSignal&&!state.open){openTrade(dir,c.c);state.lastSignal=dir;$("signal").textContent=dirText(dir)+" · "+fmt(c.c);$("signal").className="pill "+(dir==="LONG"?"green":"red");}
}
function openTrade(dir,p){const pip=.1,slDist=+state.settings.sl*pip,tpDist=+state.settings.tp*pip;state.open={dir,entry:p,sl:dir==="LONG"?p-slDist:p+slDist,tp:dir==="LONG"?p+tpDist:p-tpDist,time:Date.now()};state.trades.push({...state.open,exit:null,pnl:null,reason:"باز"});persist();render()}
function checkExit(p){if(!state.open)return;let o=state.open,hitSL=o.dir==="LONG"?p<=o.sl:p>=o.sl,hitTP=o.dir==="LONG"?p>=o.tp:p<=o.tp;if(!hitSL&&!hitTP)return;let exit=hitSL?o.sl:o.tp,won=hitTP,dist=Math.abs(exit-o.entry),pnl=(won?1:-1)*(dist/.1)*(+state.settings.value/10);let t=state.trades[state.trades.length-1];t.exit=exit;t.pnl=pnl;t.reason=won?"TP":"SL";state.balance+=pnl;state.open=null;persist();render()}
async function poll(){try{const r=await fetch("https://api.biquote.io/api/XAUUSD",{cache:"no-store"});if(!r.ok)throw Error("HTTP "+r.status);const j=await r.json();const p=+(j.mid??j.price??j.last??j.bid);if(!Number.isFinite(p))throw Error("ساختار قیمت نامعتبر");state.price=p;state.lastTick=Date.now();$("feed").textContent="فید عمومی · "+new Date().toLocaleTimeString("fa-IR");$("connection").innerHTML='<span class="green">● متصل</span> — دریافت قیمت از API عمومی؛ قیمت بروکر شما نیست.';addMinute(p,Date.now());render()}catch(e){$("feed").textContent="خطا در فید";$("connection").textContent="اتصال برقرار نشد: "+e.message+" — ممکن است سرویس موقتاً در دسترس نباشد."}}
$("save").onclick=()=>{save();$("connection").textContent="تنظیمات ذخیره شد."};
$("reset").onclick=()=>{if(confirm("حساب دمو و سابقه معاملات پاک شود؟")){state.balance=100;state.open=null;state.trades=[];state.lastSignal="";persist();render()}};
$("export").onclick=()=>{let rows=[["time","direction","entry","exit","reason","pnl"],...state.trades.map(t=>[new Date(t.time).toISOString(),t.dir,t.entry,t.exit??"",t.reason??"",t.pnl??""])];let csv=rows.map(r=>r.join(",")).join("\n");let a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv"}));a.download="gold-signal-trades.csv";a.click();URL.revokeObjectURL(a.href)};
load();poll();setInterval(poll,2000);
if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});

const chartUrl="https://www.tradingview.com/chart/?symbol=OANDA%3AXAUUSD";
$("openChart").onclick=()=>window.open(chartUrl,"_blank","noopener");
$("reloadChart").onclick=()=>{const f=$("tvFrame");f.src=f.src;};
