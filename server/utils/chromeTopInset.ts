export const SYRTIS_TOP_CHROME_HEIGHT = 72;
export const SYRTIS_VIEWPORT_FRAME_NAME = 'syrtis-viewport';

/**
 * Generates an inline style + lightweight runtime helper injected into proxied HTML
 * (HTML mode and SyrEngine mode) so that:
 *   1. At scrollY = 0, page content starts cleanly beneath the 72px floating glass chrome.
 *   2. Fixed/sticky top navbars stay parked beneath the floating chrome instead of being covered.
 *   3. Scrolling slides page content right underneath the frosted glass bar so it blurs through.
 *
 * Also supports live parent `postMessage({ type: 'SYRTIS_CHROME_INSET', insetPx })` updates
 * when the user toggles the translucent tab bar setting on or off.
 */
export function buildChromeTopInsetSnippet(insetPx: number = SYRTIS_TOP_CHROME_HEIGHT): string {
  const px = Math.max(0, Math.round(insetPx));
  const frameName = JSON.stringify(SYRTIS_VIEWPORT_FRAME_NAME);
  return (
    `<style data-syrtis-inset="1">` +
    `html[data-syrtis-top-inset="css"],html[data-syrtis-top-inset="js"]{scroll-padding-top:var(--syrtis-inset,${px}px)!important;}` +
    `html[data-syrtis-top-inset="css"] body{padding-top:var(--syrtis-inset,${px}px)!important;}` +
    `</style>` +
    `<script data-syrtis-inset="1">(function(){try{` +
    `var root=document.documentElement;` +
    `if(!root)return;` +
    `var DEFAULT_INSET=${px};` +
    `var INSET=(window.name===${frameName})?DEFAULT_INSET:0;` +
    `var origTops=typeof WeakMap==='function'?new WeakMap():null;` +
    `var trackedEls=[];` +
    `var bodyOrigPad=null;` +
    `var bodyHadImportantPad=false;` +
    `var bodyPrevPad='';` +
    `function syncRootVar(){` +
    `root.style.setProperty('--syrtis-inset',INSET+'px');` +
    `if(INSET>0){root.setAttribute('data-syrtis-top-inset',bodyOrigPad===null?'css':'js');}` +
    `else{root.removeAttribute('data-syrtis-top-inset');}` +
    `}` +
    `function applyBody(){` +
    `var b=document.body;if(!b)return;` +
    `if(bodyOrigPad===null){` +
    `bodyPrevPad=b.style.paddingTop;` +
    `bodyHadImportantPad=b.style.getPropertyPriority('padding-top')==='important';` +
    `root.removeAttribute('data-syrtis-top-inset');` +
    `bodyOrigPad=parseFloat(getComputedStyle(b).paddingTop)||0;` +
    `}` +
    `syncRootVar();` +
    `if(INSET>0){` +
    `b.style.setProperty('padding-top',(bodyOrigPad+INSET)+'px','important');` +
    `}else if(bodyPrevPad){` +
    `b.style.setProperty('padding-top',bodyPrevPad,bodyHadImportantPad?'important':'');` +
    `}else{` +
    `b.style.removeProperty('padding-top');` +
    `}` +
    `}` +
    `function adjustBars(){` +
    `if(!document.body||!origTops)return;` +
    `if(INSET<=0){` +
    `for(var k=0;k<trackedEls.length;k++){` +
    `var t=trackedEls[k];` +
    `if(!t||!t.isConnected)continue;` +
    `var rec=origTops.get(t);` +
    `if(!rec)continue;` +
    `if(rec.inlineTop){t.style.setProperty('top',rec.inlineTop,rec.important?'important':'');}` +
    `else{t.style.removeProperty('top');}` +
    `}` +
    `return;` +
    `}` +
    `var vw=window.innerWidth||root.clientWidth||0;` +
    `var vh=window.innerHeight||root.clientHeight||0;` +
    `if(vw<100||vh<100)return;` +
    `var cands=document.querySelectorAll('header,nav,[role="banner"],[style*="fixed"],[style*="sticky"],body>div,body>div>div');` +
    `for(var i=0;i<cands.length;i++){` +
    `var el=cands[i];` +
    `if(!(el instanceof HTMLElement)||el===document.body)continue;` +
    `var cs=getComputedStyle(el);` +
    `var pos=cs.position;` +
    `if(pos!=='fixed'&&pos!=='sticky')continue;` +
    `if(cs.top==='auto')continue;` +
    `var r=el.getBoundingClientRect();` +
    `if(r.height<16||r.height>220||r.width<vw*0.35)continue;` +
    `if(r.bottom>vh*0.55)continue;` +
    `if(!origTops.has(el)){` +
    `var curTop=parseFloat(cs.top);` +
    `if(!isFinite(curTop)||curTop<-4||curTop>48)continue;` +
    `origTops.set(el,{base:curTop,inlineTop:el.style.top,important:el.style.getPropertyPriority('top')==='important'});` +
    `trackedEls.push(el);` +
    `}` +
    `var info=origTops.get(el);` +
    `var next=(info.base+INSET)+'px';` +
    `if(el.style.top!==next){el.style.setProperty('top',next,'important');}` +
    `}` +
    `}` +
    `var timer=null;` +
    `function schedule(){if(timer)return;timer=setTimeout(function(){timer=null;applyBody();adjustBars();},80);}` +
    `function run(){applyBody();adjustBars();}` +
    `syncRootVar();` +
    `if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',run,{once:true});}else{run();}` +
    `window.addEventListener('load',function(){run();setTimeout(run,250);setTimeout(run,900);},{once:true});` +
    `window.addEventListener('resize',schedule,{passive:true});` +
    `window.addEventListener('message',function(ev){` +
    `if(ev.source!==window.parent)return;` +
    `var d=ev.data;` +
    `if(!d||d.type!=='SYRTIS_CHROME_INSET')return;` +
    `var val=Number(d.insetPx);` +
    `INSET=isFinite(val)&&val>0?Math.min(160,Math.round(val)):0;` +
    `run();` +
    `});` +
    `if(typeof MutationObserver==='function'){` +
    `var mo=new MutationObserver(schedule);` +
    `mo.observe(root,{childList:true,subtree:true});` +
    `setTimeout(function(){try{mo.disconnect();}catch(_e){}},8000);` +
    `}` +
    `document.addEventListener('keydown',function(ev){` +
    `if(!ev||ev.repeat||ev.isComposing)return;` +
    `var tgt=ev.target;` +
    `var isEd=Boolean(tgt&&(tgt.tagName==='INPUT'||tgt.tagName==='TEXTAREA'||tgt.tagName==='SELECT'||tgt.isContentEditable));` +
    `if(window.parent&&window.parent!==window){` +
    `window.parent.postMessage({type:'SYRTIS_IFRAME_KEYDOWN',key:ev.key||'',code:ev.code||'',ctrlKey:Boolean(ev.ctrlKey),shiftKey:Boolean(ev.shiftKey),altKey:Boolean(ev.altKey),metaKey:Boolean(ev.metaKey),isEditable:isEd},'*');` +
    `}` +
    `},true);` +
    `}catch(_e){}})();</script>`
  );
}
