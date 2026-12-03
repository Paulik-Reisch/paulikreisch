import {escapeHTML as e} from './model.mjs';
import {customLinkBridge} from './link-navigation.mjs';
import {resolvePageTokens} from './seo.mjs';
export function resolveAssets(source,files){let result=source;for(const file of [...files].sort((a,b)=>b.path.length-a.path.length)){result=result.split('{{asset:'+file.path+'}}').join(file.target);for(const quote of ['"',"'",'`'])result=result.split(quote+file.path+quote).join(quote+file.target+quote);result=result.split('url('+file.path+')').join('url('+file.target+')');}return result;}
export const CHILD_CSP="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https://static.paulikreisch.de data:; media-src https://static.paulikreisch.de; font-src https://static.paulikreisch.de; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const FRAME_BRIDGE=`<script>(function(){var origin=new URL(document.baseURI).origin;function send(message){if(origin!=="null")parent.postMessage(message,origin);}function h(){var d=document.documentElement,b=document.body;return Math.ceil(Math.max(d?d.scrollHeight:0,d?d.offsetHeight:0,b?b.scrollHeight:0,b?b.offsetHeight:0));}function report(){var v=h();if(v>0)send({__prCustomFrame:"height",value:v});}function to(y){send({__prCustomFrame:"scroll",value:Math.max(0,Math.round(y))});}Element.prototype.scrollIntoView=function(){var y=this.getBoundingClientRect().top+(window.scrollY||window.pageYOffset||0);to(y);};window.scrollTo=function(a,b){var v=(a&&typeof a==="object")?(a.top||0):(typeof b==="number"?b:(typeof a==="number"?a:0));to(v);};window.scroll=window.scrollTo;window.scrollBy=function(a,b){var v=(a&&typeof a==="object")?(a.top||0):(typeof b==="number"?b:0);to((window.scrollY||0)+v);};if(typeof ResizeObserver!=="undefined")new ResizeObserver(report).observe(document.documentElement);window.addEventListener("load",report);window.addEventListener("resize",report);report();})();<\/script>`;
/** The document inside the sandboxed frame. resolvePage maps a {{page:x}} token to its target. */
export function customChild(doc,{preview=false,resolvePage=null}={}){
  const files=doc.files??[],pageTokens=source=>resolvePage?resolvePageTokens(source,resolvePage):source;
  const html=pageTokens(resolveAssets(doc.code.html,files)),css=resolveAssets(doc.code.css,files),js=pageTokens(resolveAssets(doc.code.js,files)).replace(/<\/script/gi,'<\\/script');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${e(CHILD_CSP)}">${customLinkBridge({preview})}<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}${css.replace(/<\/style/gi,'<\\/style')}</style></head><body>${html}<script>${js}</script>${FRAME_BRIDGE}</body></html>`;
}
const FRAME_ATTRS=preview=>`title="Customseite" sandbox="allow-scripts${preview?'':' allow-top-navigation-by-user-activation'}" referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'"`;
const FRAME_STYLE='style="display:block;width:100%;height:80vh;min-height:500px;border:0;background:white"';
/** Inline frame (srcdoc), or a crawlable frame document at `src` for indexed public pages. */
export function customFrame(doc,{preview=false,resolvePage=null,src=null}={}){
  if(src)return `<iframe ${FRAME_ATTRS(false)} src="${e(src)}" ${FRAME_STYLE}></iframe>`;
  return `<iframe ${FRAME_ATTRS(preview)} srcdoc="${e(customChild(doc,{preview,resolvePage}))}" ${FRAME_STYLE}></iframe>`;
}
/** Headers for a frame document that is served on its own. The CSP sandbox keeps an opaque origin even when opened directly. */
export const FRAME_HEADERS={'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, indexifembedded','content-security-policy':CHILD_CSP+'; sandbox allow-scripts allow-top-navigation-by-user-activation; frame-ancestors https://lp.paulikreisch.de'};
