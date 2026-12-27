import { chromium } from 'playwright';
import path from 'node:path';

export async function launch() {
  const browser = await chromium.launch({channel:'chrome',headless:true,
    ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging']});
  const cdp = await browser.newBrowserCDPSession();
  let index = 0;
  const calls = new Map(), listeners = new Map();
  cdp.on('Target.receivedMessageFromTarget', ({sessionId,message}) => {
    const data = JSON.parse(message);
    if (data.id) {
      const pair = calls.get(data.id);
      if (!pair) return;
      clearTimeout(pair.timeout);
      if (data.error) pair.reject(Error(data.error.message));
      else pair.resolve(data.result);
      calls.delete(data.id);
    } else listeners.get(sessionId)?.(data);
  });
  async function tab() {
    const {targetId} = await cdp.send('Target.createTarget',{url:'about:blank'});
    const {sessionId} = await cdp.send('Target.attachToTarget',{targetId});
    function send(method,params={}) {
      const id = ++index;
      return new Promise((resolve,reject) => {
        const timeout = setTimeout(() => {
          calls.delete(id);
          reject(Error('Chrome timed out: '+method+' '+(params.expression || '')));
        },15000);
        calls.set(id,{resolve,reject,timeout});
        cdp.send('Target.sendMessageToTarget',{sessionId, message:JSON.stringify({id,method,params})}).catch(reject);
      });
    }
    const evaluate = async expression => {
      const {result,exceptionDetails} = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    return {send,evaluate,on:cb => listeners.set(sessionId,cb),go:url=>send('Page.navigate',{url})};
  }
  try {
    const {id} = await cdp.send('Extensions.loadUnpacked',{path:path.resolve('extension')});
    return {browser,tab, url:'chrome-extension://'+id+'/panel.html'};
  } catch(e) { await browser.close(); throw e; }
}
