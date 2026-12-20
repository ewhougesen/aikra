import {readUSDC,formatUSDC,splitFunding,planRequest} from './funding.js';
const $=q=>document.querySelector(q);
const sky=$('#sky');
function draw(){
 const w=sky.clientWidth,h=sky.clientHeight,d=Math.min(devicePixelRatio,2);
 sky.width=w*d; sky.height=h*d;
 const c=sky.getContext('2d'); c.scale(d,d);
 let n=460;const r=()=>((n=n*16807%2147483647)/2147483647);
 for(let i=0;i<w*h/780;i++){
   const x=r()*w,y=r()*h,size=.17+r()**4*.88;
   c.fillStyle='rgba(195,218,255,'+(.10+r()*.62)*(x<w*.45?.42:1)+')';
   c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();
 }
}
draw();window.addEventListener('resize',draw);
const menu=$('#menu'),links=$('#links');
function toggleMenu(open,restore=false){
 links.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));
 if(open)links.querySelector('a').focus({preventScroll:true});
 else if(restore)menu.focus({preventScroll:true});
}
menu.onclick=()=>toggleMenu(!links.classList.contains('open'));
links.onclick=()=>toggleMenu(false);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&links.classList.contains('open'))toggleMenu(false,true);
});
for(const name of ['click','focusin'])document.addEventListener(name,e=>{
 if(!links.contains(e.target)&&!menu.contains(e.target)&&links.classList.contains('open'))toggleMenu(false);
});
matchMedia('(max-width:950px)').addEventListener('change',()=>toggleMenu(false));
const amount=$('#amount'),limit=$('#limit'),available=$('#available');
let perRequest=true;
function calculate(){
 let split,active;
 const error=$('#amountError');
 for(const field of [amount,limit,available]){
  field.removeAttribute('aria-invalid');field.setAttribute('aria-describedby','calculationNote');
 }
 try{
  if(perRequest){
   active=limit;const cost=readUSDC(limit.value);
   active=available;const left=readUSDC(available.value,true);
   active=limit;split=planRequest(cost,left);
  }else{
   active=amount;split=splitFunding(readUSDC(amount.value));
  }
 }catch(e){
  error.textContent=e.message;
  active.setAttribute('aria-invalid','true');active.setAttribute('aria-describedby','amountError');
 }
 error.hidden=!!split;
 $('#estimate').hidden=!split;
 if(!split)return;
 const money=micros=>formatUSDC(micros)+' USDC';
 const covered=split.settledMicros===0;
 $('#fundLabel').textContent=covered?'Covered by existing credits':'Required swap output';
 $('#swapTotal').textContent=covered?'No swap':money(split.settledMicros);
 $('#totalRow').hidden=!perRequest;
 $('.fundBar').hidden=covered;
 $('.carry').hidden=!perRequest;
 $('#apiShare').textContent=money(split.providerMicros);
 $('#feeShare').textContent=money(split.feeMicros);
 $('#leftShare').textContent=perRequest?money(split.remainingMicros):'';
}
function selectMode(request){
 perRequest=request;
 $('#byRequest').setAttribute('aria-pressed',String(request));
 $('#byConversion').setAttribute('aria-pressed',String(!request));
 $('#requestFields').hidden=!request;$('#conversionFields').hidden=request;
 calculate();
}
for(const field of [amount,limit,available])field.oninput=calculate;
$('#byRequest').onclick=()=>selectMode(true);
$('#byConversion').onclick=()=>selectMode(false);
selectMode(true);
const video=$('video'), dialog=$('#film');
for(const el of document.querySelectorAll('[data-time]'))el.onclick=()=>{
 dialog.showModal();video.currentTime=+el.dataset.time;
 video.play().catch(()=>{video.controls=true});
};
dialog.onclose=()=>video.pause();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
$('.close').onclick=()=>dialog.close();

const mintAddress = $('#mintAddress').textContent.trim();
$('#copyMint').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(mintAddress);
    $('#copyStatus').textContent = 'Mint address copied.';
  } catch {
    $('#copyStatus').textContent = 'Select the mint address to copy it.';
  }
});
