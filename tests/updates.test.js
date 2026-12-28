import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync('extension/updates.js','utf8');
const api='https://api.github.com/repos/6hemp/tochny-hod/releases/latest';
const panel='chrome-extension://test/panel.html';
const hour=3600000;
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const published=(tag,extra={})=>({tag_name:tag,draft:false,prerelease:false,assets:[],...extra});

function fixture(installed='2.2.3',storage={}) {
  const events={},requests=[],alarms=[];
  const hook=name=>({addListener:fn=>{events[name]=fn;}});
  const env={data:published('v2.10.0'),time:1000000000,events,requests,alarms,storage};
  const chrome={
    runtime:{id:'test',getManifest:()=>({version:installed}),getURL:()=>panel,
      onInstalled:hook('install'),onStartup:hook('startup'),onMessage:hook('message')},
    storage:{local:{get:async()=>storage,set:async value=>Object.assign(storage,value)}},
    alarms:{get:async()=>undefined,create:(name,options)=>alarms.push({name,...options}),onAlarm:hook('alarm')},
    action:{setBadgeText:async({text})=>{env.badge=text;},setBadgeBackgroundColor:async()=>{}}
  };
  runInNewContext(source,{chrome,Date:{now:()=>env.time},AbortSignal,fetch:async(url,options)=>{
    requests.push({url,options});
    if (env.offline) throw Error('offline');
    return {ok:!env.httpError,json:async()=>env.data};
  }});
  env.check=(manual=false)=>new Promise(resolve=>{
    assert.equal(events.message({target:'check-release',manual},{id:'test',url:panel+'?popup=1'},resolve),true);
  });
  return env;
}

test('Update checks use only the public latest release endpoint and no credentials',async()=>{
  const manifest=JSON.parse(readFileSync('extension/manifest.json','utf8'));
  assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src 'self' "+api));
  assert.ok(manifest.permissions.includes('alarms') && manifest.permissions.includes('storage'));
  assert.equal(manifest.host_permissions.some(s=>s.includes('github')),false);
  const f=fixture();
  for (const url of [panel+'?runner=1','https://lichess.org/analysis']) {
    assert.equal(f.events.message({target:'check-release',manual:true},{id:'test',url},assert.fail),undefined);
  }
  assert.equal(f.requests.length,0);
  f.events.install();
  await Promise.all([f.check(),f.check(true)]);
  assert.equal(f.requests.length,1);
  const {url,options}=f.requests[0];
  assert.equal(url,api);
  assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'no-referrer');
  assert.equal(options.redirect,'error');
  assert.equal(options.body,undefined);
  assert.equal(f.alarms[0].periodInMinutes,60);
});

test('Compare numeric versions, ignore drafts and previews, validate the ZIP name and clear stale badges',async()=>{
  const f=fixture();
  f.data=published('v2.10.0',{assets:[{name:'Tochny-Hod-Chrome-2.10.0.zip',state:'uploaded'}]});
  assert.equal((await f.check()).zip,true);
  assert.equal(f.badge,'↑');
  f.data=published('3.0.0',{assets:[{name:'unrelated.zip',state:'uploaded'}]});
  assert.equal((await f.check(true)).zip,false);
  for (const tag of ['v2.2.3','2.2.3.0','v2.1.99','v1.99.99']) {
    f.data=published(tag);
    assert.equal((await f.check(true)).tag,undefined);
    assert.equal(f.badge,'');
  }
  for (const data of [published('v9.0.0',{prerelease:true}),published('v9.0.0',{draft:true}),
    published('v4.0.0-beta'),published('v4.0.0/../../other'),published('v70000.0.0'),{}]) {
    f.data=data;
    assert.equal((await f.check(true)).tag,undefined);
    assert.equal(f.badge,'');
  }
  const upgraded=fixture('2.10.0',{releaseCheck:{installed:'2.2.3',tag:'v2.10.0',attempted:f.time}});
  assert.equal((await upgraded.check()).tag,undefined);
  assert.equal(upgraded.badge,'');
});

test('Daily cache survives worker restarts, alarms retry failures and preserve a known update offline',async()=>{
  const f=fixture();
  f.events.startup();
  await settle();
  const next=fixture('2.2.3',f.storage);
  next.time+=23*hour;
  next.events.startup();
  await next.check();
  assert.equal(next.requests.length,0);
  next.time+=hour;
  next.offline=true;
  next.events.alarm(next.alarms[0]);
  await settle();
  assert.equal(next.requests.length,1);
  assert.equal(next.storage.releaseCheck.failed,true);
  assert.equal(next.badge,'↑');
  next.time+=hour-1;
  assert.equal((await next.check()).tag,'v2.10.0');
  assert.equal(next.requests.length,1);
  next.time++;
  next.offline=false;
  next.httpError=true;
  assert.equal((await next.check()).failed,true);
  next.httpError=false;
  next.data=published('v2.2.3');
  assert.equal((await next.check(true)).failed,false);
  assert.equal(next.badge,'');
  assert.equal(next.requests.length,3);
});
