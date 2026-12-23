// SPDX-License-Identifier: GPL-3.0-only
// Software-only tests of the public Chrome flasher. Never touches a device.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectFwsc,compatibleDevice} from './fwsc-check.mjs';

const SIZE=609912;
function packageFor(product='FM-1_986',loader=true){
  const arr=new Uint8Array(SIZE);
  for(let i=0;i<20;i++)arr[i*0x30+0x2f]=0x7d;
  for(let i=0;i<product.length;i++)arr[i*0x30+0x2f]=(product.charCodeAt(i)+i+1)&255;
  if(loader)arr.set(new TextEncoder().encode('FELUCCA-LOADER-1'),603232);
  return arr;
}
test('P5.8 shape is accepted without an SHA release manifest',()=>{
  const info=inspectFwsc(packageFor(),'EXS_MT4_P58_ENCODER_FIX.fwsc');
  assert.equal(info.product,'FM-1_986');
  assert.equal(info.size,SIZE);
  assert.equal(info.imageSize,SIZE-20);
});
test('subsequent P5.9 filename is accepted unchanged',()=>{
  assert.equal(inspectFwsc(packageFor(),'EXS_MT4_v030_P59.fwsc').product,'FM-1_986');
});
test('only .fwsc files accepted',()=>{
  assert.throws(()=>inspectFwsc(packageFor(),'test.zip'),/\.fwsc/);
});
test('a short or oversized package is rejected',()=>{
  assert.throws(()=>inspectFwsc(new Uint8Array(960),'x.fwsc'),/Dimensione/);
  assert.throws(()=>inspectFwsc(new Uint8Array(5*1024*1024),'x.fwsc'),/Dimensione/);
});
test('wrong model (FM-2) is refused',()=>{
  assert.throws(()=>inspectFwsc(packageFor('FM-2_986'),'x.fwsc'),/non FM-1/);
});
test('missing or altered loader marker is refused',()=>{
  assert.throws(()=>inspectFwsc(packageFor('FM-1_986',false),'x.fwsc'),/Loader/);
});
test('compatible FM-1 user firmware identity, not pinned version',()=>{
  const candidate=inspectFwsc(packageFor(),'test.fwsc');
  assert.equal(compatibleDevice({text:'FM-1_981',model:'FM-1',version:981},candidate),true);
  assert.equal(compatibleDevice({text:'ota-FM-1_981',model:'ota-FM-1',version:981},candidate),true);
  assert.equal(compatibleDevice({text:'FM-2_981',model:'FM-2',version:981},candidate),false);
  assert.equal(compatibleDevice(null,candidate),false);
});
test('site no longer pins P5.1 or release.json',()=>{
  const app=readFileSync(new URL('./app.mjs',import.meta.url),'utf8');
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.doesNotMatch(app,/fetch\(['\"]\.\/release\.json|9cba756d32b8a679|function loadRelease/);
  assert.doesNotMatch(html,/P5\.1|disabled>\s*<button.*downloadBtn/);
  assert.match(html,/accept="\.fwsc/);
  assert.match(app,/inspectFwsc\(item\.raw,item\.name\)/);
  assert.match(app,/allowUnverifiedFelucca:false/);
});

test('Native extended identity and flash eligibility', async()=>{
  const {flashGate}=await import('./fwsc-check.mjs');
  const native=inspectFwsc(packageFor('FM-1_99100'),'a08.fwsc');
  const r19=inspectFwsc(packageFor('FM-1_932'),'r19.fwsc');
  assert.equal(native.product,'FM-1_99100');
  const old={text:'FM-1_932',model:'FM-1',flash:0xB36014};
  const next={text:'FM-1_99100',model:'FM-1',flash:0x856014};
  assert.equal(flashGate(old,native),'');
  assert.equal(flashGate(next,r19),'');
  assert.match(flashGate({...old,flash:0},native),/JEDEC/);
  assert.match(flashGate({...old,flash:0x123456},native),/sconosciuto/);
  assert.equal(flashGate({...old,flash:0},r19),'');
  assert.throws(()=>inspectFwsc(packageFor('FM-1_9910'),'x.fwsc'),/non FM-1/);
});

test('owner legacy exception is explicit and exact A08 / old verified board only',async()=>{
  const {flashGate,ownerA08Eligible,A08_OWNER_SHA}=await import('./fwsc-check.mjs');
  const id={model:'FM-1',text:'FM-1_931',flash:0};
  const cand={model:'FM-1',product:'FM-1_99100',size:616895};
  const owner={enabled:true,confirmed:true,priorJedec:0x856014,hash:A08_OWNER_SHA};
  assert.equal(ownerA08Eligible(id,cand,A08_OWNER_SHA,true),true);
  assert.match(flashGate(id,cand),/JEDEC/);
  assert.equal(flashGate(id,cand,owner),'');
  for(const o of [{...owner,confirmed:false},{...owner,enabled:false},
      {...owner,priorJedec:0xB36014},{...owner,hash:'bad'}]){
    assert.match(flashGate(id,cand,o),/JEDEC/);
  }
  assert.match(flashGate({...id,text:'FM-1_932'},cand,owner),/JEDEC/);
  assert.match(flashGate({...id,flash:0x000001},cand,owner),/sconosciuto/);
  assert.match(flashGate({...id,text:'ota-FM-1_900',model:'ota-FM-1'},cand,owner),/JEDEC/);
  assert.match(flashGate(id,{...cand,product:'FM-1_99200'},owner),/JEDEC/);
  assert.match(flashGate(id,{...cand,size:616896},owner),/JEDEC/);
  assert.equal(flashGate({...id,flash:0x856014},cand),'');
});

test('browser entry module starts and fails closed before probe, including owner mode',async()=>{
  for(const owner of [null,'a08','a09','a10']){
    const elements=new Map();
    const get=id=>{
      if(!elements.has(id))elements.set(id,{textContent:'',className:'',checked:false,disabled:true,hidden:true,addEventListener(){}});
      return elements.get(id);
    };
    globalThis.document={getElementById:get};
    globalThis.location={search:owner?'?'+owner+'-owner-old=1':''};
    globalThis.window={isSecureContext:true};
    try {
      await import('./app.mjs?v=init-smoke-'+owner);
      assert.match(get('releaseStatus').textContent,owner?new RegExp('Collaudo '+owner.toUpperCase()+'.*rev. 5'):/Flasher universale.*rev. 5/);
      assert.equal(get('probeBtn').disabled,false);
      assert.equal(get('firmware').disabled,false);
      assert.equal(get('flashBtn').disabled,true);
      assert.equal(get('ownerSection').hidden,true);
    } finally {
      delete globalThis.document;delete globalThis.location;delete globalThis.window;
    }
  }
});

test('A09 owner exception requires exact A08 identity, A09 hash, size and prior verified chip',async()=>{
  const {flashGate,ownerA09Eligible,A09_OWNER_SHA}=await import('./fwsc-check.mjs');
  const id={model:'FM-1',text:'FM-1_99100',flash:0};
  const cand={model:'FM-1',product:'FM-1_99400',size:616895};
  const owner={enabled:true,mode:'a09',confirmed:true,priorJedec:0x856014,hash:A09_OWNER_SHA};
  assert.equal(ownerA09Eligible(id,cand,A09_OWNER_SHA,true),true);
  assert.match(flashGate(id,cand),/JEDEC/);
  assert.equal(flashGate(id,cand,owner),'');
  for(const o of [{...owner,confirmed:false},{...owner,enabled:false},{...owner,mode:'a08'},{...owner,priorJedec:0xB36014},{...owner,hash:'bad'}])assert.match(flashGate(id,cand,o),/JEDEC/);
  for(const text of ['FM-1_931','FM-1_932','FM-1_99400'])assert.match(flashGate({...id,text},cand,owner),/JEDEC/);
  assert.match(flashGate({...id,flash:1},cand,owner),/sconosciuto/);
  assert.match(flashGate(id,{...cand,product:'FM-1_99300'},owner),/JEDEC/);
  assert.match(flashGate(id,{...cand,size:616896},owner),/JEDEC/);
  assert.equal(flashGate({...id,flash:0x856014},cand),'');
});

test('A10 owner exception is exact and fail-closed',async()=>{
 const {flashGate,ownerA10Eligible,A10_OWNER_SHA}=await import('./fwsc-check.mjs');
 const id={model:'FM-1',text:'FM-1_99400',flash:0};
 const cand={model:'FM-1',product:'FM-1_99500',size:616895};
 const owner={enabled:true,mode:'a10',confirmed:true,priorJedec:0x856014,hash:A10_OWNER_SHA};
 assert.equal(ownerA10Eligible(id,cand,A10_OWNER_SHA,true),true);
 assert.equal(flashGate(id,cand,owner),'');
 assert.match(flashGate(id,cand),/JEDEC/);
 for(const o of [{...owner,confirmed:false},{...owner,enabled:false},{...owner,mode:'a08'},{...owner,mode:'a09'},{...owner,priorJedec:0xB36014},{...owner,hash:'bad'}])assert.match(flashGate(id,cand,o),/JEDEC/);
 for(const text of ['FM-1_931','FM-1_99100','FM-1_99500'])assert.match(flashGate({...id,text},cand,owner),/JEDEC/);
 assert.match(flashGate({...id,flash:1},cand,owner),/sconosciuto/);
 assert.match(flashGate(id,{...cand,product:'FM-1_99400'},owner),/JEDEC/);
 assert.match(flashGate(id,{...cand,size:cand.size+1},owner),/JEDEC/);
 assert.equal(flashGate({...id,flash:0x856014},cand),'');
});

test('universal owner mode: Native to exact R19 rollback only, fail-closed otherwise',async()=>{
 const {flashGate,ownerNativeEligible,R19_OWNER_SHA}=await import('./fwsc-check.mjs');
 const id={model:'FM-1',text:'FM-1_99900',flash:0};
 const cand={model:'FM-1',product:'FM-1_932',size:610201};
 const owner={enabled:true,mode:'native',confirmed:true,priorJedec:0x856014,hash:R19_OWNER_SHA,expected:R19_OWNER_SHA};
 assert.equal(ownerNativeEligible(id,cand,R19_OWNER_SHA,R19_OWNER_SHA),true);
 assert.equal(flashGate(id,cand,owner),'');
 assert.match(flashGate(id,cand),/JEDEC/);
 const other='a'.repeat(64);
 for(const o of [{...owner,confirmed:false},{...owner,enabled:false},{...owner,priorJedec:0xB36014},
   {...owner,expected:other},{...owner,hash:other,expected:other}])assert.match(flashGate(id,cand,o),/JEDEC/);
 assert.match(flashGate(id,{...cand,product:'FM-1_931'},owner),/JEDEC/);
 assert.match(flashGate(id,{...cand,size:610202},owner),/JEDEC/);
 assert.match(flashGate({...id,flash:1},cand,owner),/sconosciuto/);
 for(const bad of [{...id,flash:0xB36014},{...id,text:'FM-1_931'},{...id,model:'FM-2',text:'FM-2_99900'}])
   assert.equal(ownerNativeEligible(bad,cand,R19_OWNER_SHA,R19_OWNER_SHA),false);
 // Native to Native is unchanged.
 assert.equal(ownerNativeEligible(id,{model:'FM-1',product:'FM-1_99500',size:616895},other,other),true);
});
