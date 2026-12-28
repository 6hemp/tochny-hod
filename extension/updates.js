// Public metadata only. Never fetch or execute code from a release.
(() => {
  const api = 'https://api.github.com/repos/6hemp/tochny-hod/releases/latest';
  const installed = chrome.runtime.getManifest().version;
  const panel = chrome.runtime.getURL('panel.html');
  const alarm = 'check-github-release';
  const hour = 3600000;
  let checking;

  function parts(version) {
    if (typeof version !== 'string' || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(version)) return;
    const numbers = version.split('.').map(Number);
    if (numbers.every(n => n <= 65535) && numbers.some(Boolean)) return numbers;
  }
  function newer(version) {
    const next = parts(version), current = parts(installed);
    if (!next || !current) return false;
    for (let i=0;i<4;i++) {
      const diff = (next[i] || 0) - (current[i] || 0);
      if (diff) return diff > 0;
    }
    return false;
  }

  async function latest() {
    const response = await fetch(api,{
      credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
      cache:'no-store',signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw Error('GitHub unavailable');
    const data = await response.json();
    const tag = data.tag_name;
    const version = typeof tag === 'string' && tag.replace(/^v/,'');
    if (data.draft !== false || data.prerelease !== false || !parts(version)) throw Error('Invalid release');
    if (!newer(version)) return {};
    const file = 'Tochny-Hod-Chrome-'+version+'.zip';
    const zip = data.assets?.some(asset=>asset.name===file && asset.state==='uploaded') || false;
    return {tag,zip};
  }

  async function refresh(manual) {
    const {releaseCheck:cache} = await chrome.storage.local.get('releaseCheck');
    let state = cache?.installed === installed ? cache : {installed};
    const age = Date.now() - state.attempted;
    const interval = manual ? 0 : state.failed ? hour : 24*hour;
    if (!(age >= 0 && age < interval)) {
      try {
        const release = await latest();
        state = {installed,...release,attempted:Date.now(),failed:false};
      } catch {
        // Keep the last known offer while offline.
        state = {...state,attempted:Date.now(),failed:true};
      }
      await chrome.storage.local.set({releaseCheck:state});
    }
    if (state.tag) await chrome.action.setBadgeBackgroundColor({color:'#12664b'});
    await chrome.action.setBadgeText({text:state.tag ? '↑' : ''});
    return state;
  }
  function check(manual=false) {
    if (!checking) checking=refresh(manual).finally(()=>{checking=undefined;});
    return checking;
  }

  function automatic() { check().catch(()=>{}); }
  async function schedule() {
    if (!await chrome.alarms.get(alarm)) {
      await chrome.alarms.create(alarm,{periodInMinutes:60});
    }
  }
  chrome.alarms.onAlarm.addListener(event=>{ if (event.name===alarm) automatic(); });
  chrome.runtime.onInstalled.addListener(automatic);
  chrome.runtime.onStartup.addListener(automatic);
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (message?.target!=='check-release' || sender.id!==chrome.runtime.id ||
        (sender.url!==panel && sender.url!==panel+'?popup=1')) return;
    check(message.manual===true).then(reply,()=>reply({installed,failed:true}));
    return true;
  });
  // Alarms may be cleared when Chrome or the extension restarts.
  schedule().catch(()=>{});
})();
