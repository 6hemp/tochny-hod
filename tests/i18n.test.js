import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {languageOf,translate,decimal,messages} from '../extension/i18n.js';
import {parseLimit} from '../extension/engine.js';
import {fitSpacing} from '../extension/layout.js';

const read = file => readFileSync('extension/'+file,'utf8');
const html = read('panel.html');
const languages = ['ru','en','fr'];

test('Menu flags, panel strings and Chrome metadata exist for every language',()=>{
  const manifest=JSON.parse(read('manifest.json'));
  assert.equal(manifest.default_locale,'ru');
  assert.equal(languageOf('bogus'),'ru');
  for (const [key,translations] of Object.entries(messages)) {
    assert.equal(translations.length,3,key);
    assert.ok(translations.every(value=>value.trim()),key);
    assert.doesNotMatch(translations.slice(1).join(''),/[а-яё]/i,key);
  }
  for (const [,key] of html.matchAll(/data-i18n="([^"]+)"/g)) assert.ok(messages[key],key);
  for (const lang of languages) {
    assert.ok(html.includes('data-language="'+lang+'"'));
    assert.ok(html.includes('id="flag-'+lang+'"'));
    const metadata=JSON.parse(read('_locales/'+lang+'/messages.json'));
    for (const [,key] of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) {
      assert.ok(metadata[key]?.message,key);
    }
    assert.equal(metadata.extensionName.message,translate(lang,'name'));
    assert.ok(metadata.extensionDescription.message.length<=132);
  }
});

test('Boosty opens the donation page directly from the footer',()=>{
  const links=[...html.matchAll(/<a\s[^>]+>/g)];
  assert.equal(links.length,1);
  assert.match(links[0][0],/href="https:\/\/boosty\.to\/bhemp\/donate"/);
  assert.match(links[0][0],/target="_blank" rel="noopener noreferrer"/);
  assert.ok(links[0].index>html.indexOf('</main>'));
});

test('Spacing fills the available height up to the roomy layout, including wrapped translations',()=>{
  for (const [height,maximum,base,slope] of [[599,3,548,23],[764,10,600,26]]) {
    let previous=maximum;
    for (const extra of [0,16,34,48]) {
      const measure=space=>base+extra+slope*space;
      const fitted=fitSpacing(height,maximum,measure);
      assert.ok(fitted>0 && fitted<=previous);
      assert.ok(measure(fitted)<=height);
      assert.ok(height-measure(fitted)<1.1);
      previous=fitted;
    }
  }
  assert.equal(fitSpacing(950,10,s=>600+26*s),10);
  assert.equal(fitSpacing(470,3,s=>548+23*s),0);
});

const noop=()=>{};
function view(prefs,search) {
  const elements={},events={};
  let nextId=0;
  function el(id) {
    return elements[id]??={textContent:'',classList:{toggle:noop},focus:noop,children:[],
      setAttribute(k,v){this[k]=v;},getAttribute(k){return this[k];},removeAttribute(k){delete this[k];},
      add(child){this.children.push(child);},append(child){this.children.push(child);},replaceChildren(){this.children=[];}};
  }
  const buttons=languages.map((language,index)=>Object.assign(el(language),{
    dataset:{language},textContent:['Русский','English','Français'][index]
  }));
  const labels=[...html.matchAll(/data-i18n="([^"]+)"/g)].map(([,key])=>Object.assign(el('label-'+key),{dataset:{i18n:key}}));
  const port={onMessage:{addListener:noop},onDisconnect:{addListener:noop},postMessage:noop};
  const ctx=createContext({
    localStorage:prefs,location:{search},URLSearchParams,languageOf,translate,decimal,parseLimit,fitPanel:noop,
    window:{addEventListener:(name,fn)=>events[name]=fn},
    document:{body:el('body'),documentElement:{},getElementById:el,createElement:()=>el(++nextId),
      querySelectorAll:selector=>selector==='[data-language]'?buttons:selector==='[data-i18n]'?labels:[]},
    Option:class {constructor(text,value){this.text=text;this.value=value;}},
    chrome:{runtime:{connect:()=>port}}
  });
  runInContext(read('panel.js').replace(/^import .*$/gm,''),ctx);
  return {ctx,el,events};
}

test('Switching languages updates both views, the current result and presets without changing the search',()=>{
  const prefs={duration:'custom',seconds:'0,35',holdCtrl:'true',backgroundView:JSON.stringify({
    version:2,fields:['game','whiteTurn','searching',{depth:13,target:18,score:'+1,35'},'e2','e4','e4',13,'+1,35','e4  e5','queued'],
    hidden:[false,true,false]
  })};
  const popup=view(prefs,'?popup=1');
  const panel=view(prefs,'');
  assert.equal(popup.el('turn').textContent,'Ход белых');
  const original=prefs.backgroundView;
  popup.el('en').onclick();
  panel.events.storage({key:'language'});
  for (const {ctx,el} of [panel,popup]) {
    assert.equal(ctx.document.documentElement.lang,'en');
    assert.equal(el('currentFlag').href,'#flag-en');
    assert.equal(el('currentLanguage').textContent,'English');
    assert.equal(el('label-donate').textContent,'Support the creator on Boosty');
    assert.equal(el('turn').textContent,'White to move');
    assert.equal(el('playStatus').textContent,translate('en','queued'));
    assert.equal(el('detail').textContent,'Depth 13 / 18  ·  For White +1.35');
    assert.equal(el('limit').value,'0.35');
    assert.equal(el('duration').children.at(-1).text,'Custom time');
    assert.equal(el('score').textContent,'+1.35');
  }
  panel.el('fr').onclick();
  popup.events.storage({key:'language'});
  assert.equal(popup.el('turn').textContent,'Aux blancs de jouer');
  assert.equal(popup.el('score').textContent,'+1,35');
  assert.equal(popup.el('duration').children.at(-1).text,'Autre durée');
  assert.equal(popup.el('limit').value,'0,35');
  assert.equal(popup.el('label-donate').textContent,'Soutenir l’auteur sur Boosty');
  assert.equal(view(prefs,'').el('currentFlag').href,'#flag-fr');
  assert.equal(prefs.backgroundView,original);
  assert.equal(prefs.seconds,'0,35');
  popup.el('ru').onclick();
  assert.equal(prefs.language,'ru');
  assert.equal(popup.el('label-name').textContent,'Точный ход');
  assert.equal(popup.el('line').textContent,'e4  e5');
});
