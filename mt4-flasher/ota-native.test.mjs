import test from 'node:test';
import assert from 'node:assert/strict';
import {pack7,parseIdentity,handshake,OUR_LOADER,FM1_PORT} from './ota-native.mjs';
function packet(text,flash=0){
  const d=new Uint8Array(34);
  d.set([0,0x59,0x11]);
  d.set(new TextEncoder().encode(text),6);
  d[30]=flash>>16;d[31]=flash>>8;d[32]=flash;
  return [0xf0,...pack7(d),0xf7];
}
const link=(short,full)=>{
  let seen=[],queue=[];
  return {seen,send(q){seen.push(q);const reply= q.length===10 ? short:full;
    if(reply)queue.push(reply);return true;},drain(){queue=[]},async read(){return queue.shift()||null;}};
};
test('JEDEC trailer does not corrupt identity; extended handshake uses same model and prefix',async()=>{
  const q=link(packet('FM-1_991',0xB36014),packet('FM-1_99100',0xB36014));
  assert.deepEqual(await handshake(q),{text:'FM-1_99100',model:'FM-1',version:99100,flash:0xB36014});
  assert.equal(q.seen.length,2);
});
test('legacy device with no full answer still identified',async()=>{
  assert.equal((await handshake(link(packet('FM-1_932'),null))).text,'FM-1_932');
});
test('foreign full answer and conflicting JEDEC are not used',async()=>{
  assert.equal((await handshake(link(packet('FM-1_991'),packet('FM-2_99100')))).text,'FM-1_991');
  assert.equal(await handshake(link(packet('FM-1_991',0xB36014),packet('FM-1_99100',0x856014))),null);
});
test('recognized loader uses legacy handshake; unknown loader is refused',async()=>{
  const q=link(packet('ota-FM-1_900',0x856014),null);
  assert.equal(OUR_LOADER(await handshake(q)),true);assert.equal(q.seen.length,1);
  assert.equal(OUR_LOADER(parseIdentity(packet('ota-FM-1_015'))),false);
});

test("Native USB product name remains discoverable after reboot",()=>{
 assert.equal(FM1_PORT.test("EXS MT4 Native A08 TEST"),true);
});
