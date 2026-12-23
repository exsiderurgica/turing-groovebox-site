// SPDX-License-Identifier: GPL-3.0-only
// EXS/MT4 universal Chrome / Android flasher. The user selects a trusted .fwsc.
// NO pinned version, external release manifest dependency or hardcoded SHA-256.
// OTA remains fail-closed on device identity / model / foreign loader mismatch.
// Uses TTG A0.3 transport, derived from Felucca / SLOOP (GPL-3.0-only).
import {logicalImage,sha256hex} from '../fm1-test-a03/fm1pkg.js?v=native-6';
import {Updater,OUR_LOADER,FM1_PORT} from './ota-native.mjs?v=native-6';
import {inspectFwsc,compatibleDevice,flashGate,flashDescription,ownerA08Eligible,ownerA09Eligible,ownerA10Eligible,ownerNativeEligible} from './fwsc-check.mjs?v=native-6';

const $=id=>document.getElementById(id);
let selected=null, busy=false, midiAccess=null, probeIdentity=null, probePort=null, wake=null;
const params=new URLSearchParams(location.search);
const universal=params.get('owner')==='old';
const expected=()=>$('digest').value.trim().toLowerCase();
const ownerMode=universal?"native":params.get("a10-owner-old")==="1"?"a10":params.get("a09-owner-old")==="1"?"a09":params.get("a08-owner-old")==="1"?"a08":null;
const ownerLabel=universal?"Native":ownerMode==="a10"?"A10":ownerMode==="a09"?"A09":"A08";
if(universal){
  $('digestPanel').hidden=false;
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(fragment.has('sha256')){
    $('digest').value=fragment.get('sha256');
    $('digest').readOnly=true;
  }
  $('digest').addEventListener('input',()=>{
    resetOwner();
    $('ack1').checked=$('ack2').checked=false;
    updateButtons();
    if(probeIdentity && selected){
      const err=gate(probeIdentity,selected);
      status('probeStatus',probeIdentity.text+' · '+flashDescription(probeIdentity)+' · '+(err||'Verifica completata'),err?'warn':'ok');
    }
  });
  $('ownerTitle').textContent="Native · vecchia FM1";
  $('ownerNote').textContent="Il dispositivo non comunica il JEDEC. Procedi solo sulla stessa unità verificata in precedenza. Non usare sulla FM1 nuova.";
} else if(ownerMode==="a10"){
  $('ownerTitle').textContent="Collaudo A10 · vecchia FM1";
  $('ownerNote').textContent="Solo per il pacchetto A10 verificato (FM-1_99500) e la stessa vecchia FM1 già collaudata con A09, che ora risponde FM-1_99400. Il JEDEC non è letto ora: conferma soltanto la lettura hardware precedente di questa unità. Non collegare un’altra FM1.";
} else if(ownerMode==="a09"){
  $('ownerTitle').textContent="Collaudo A09 · vecchia FM1";
  $('ownerNote').textContent="Solo per il pacchetto A09 verificato (FM-1_99400) e la stessa vecchia FM1 già collaudata con A08, che ora risponde FM-1_99100. Il JEDEC non è letto ora: conferma soltanto la lettura hardware precedente di questa unità. Non collegare un’altra FM1.";
}
function ownerEligible(id=probeIdentity,item=selected){
  if(universal)return !!probePort && ownerNativeEligible(id,item?.meta,item?.hash,expected());
  return !!probePort && (ownerMode==="a10"?ownerA10Eligible(id,item?.meta,item?.hash,true):ownerMode==="a09"?ownerA09Eligible(id,item?.meta,item?.hash,true):ownerA08Eligible(id,item?.meta,item?.hash,ownerMode==="a08"));
}
function ownerEvidence(id=probeIdentity,item=selected){
  return ownerEligible(id,item)?{enabled:true,mode:ownerMode,expected:expected(),confirmed:$('ownerAck').checked,priorJedec:0x856014,hash:item.hash}:null;
}
function gate(id,item){
  if(universal){
    if(item.hash!==expected())return 'Controlla lo SHA-256 della build.';
    if(id?.flash===0x856014 && ownerNativeEligible({...id,flash:0},item.meta,item.hash,expected()))return flashGate(id,item.meta);
    if(!ownerEligible(id,item))return 'Modalità riservata alla vecchia FM1 Native. Verifica unità e firmware.';
  }
  const evidence=ownerEvidence(id,item);
  const error=flashGate(id,item.meta,evidence);
  return error && evidence && !evidence.confirmed ? 'Collaudo '+ownerLabel+': conferma la verifica precedente del chip nella sezione 3 – Installa. Nessuna scrittura.' : error;
}
function resetOwner(){
  $('ownerAck').checked=false;
}
const portOf=dev=>({input:dev.link.input.id,output:dev.link.output.id});
const samePort=(a,b)=>a&&b&&a.input===b.input&&a.output===b.output;

function log(message){
  const el=$('log');
  el.textContent+=new Date().toLocaleTimeString()+' '+String(message)+'\n';
  el.scrollTop=el.scrollHeight;
}
function status(id,message,cls=''){
  const el=$(id);el.textContent=message;el.className='status '+cls;
}
const pct=x=>$('progressBar').style.width=Math.max(0,Math.min(100,x))+'%';
const isOta=id=>/^ota-/i.test(id?.model||'');
function updateButtons(){
  if(universal){
    $('digest').disabled=busy;
    const valid=/^[0-9a-f]{64}$/.test(expected());
    const match=valid && selected && selected.hash===expected();
    status('digestStatus',!valid?'Serve lo SHA-256 della build.':!selected?'Seleziona il firmware da verificare.':match?'SHA-256 verificato.':'Impronta diversa. Installazione bloccata.',match?'ok':valid&&selected?'err':'warn');
  }
  $('probeBtn').disabled=busy;
  $('firmware').disabled=busy;
  $('ack1').disabled=busy||!selected;
  $('ack2').disabled=busy||!selected;
  const eligible=ownerEligible();
  $('ownerSection').hidden=!eligible;
  $('ownerAck').disabled=busy||!eligible;
  if(!eligible)resetOwner();
  const compatible=selected && !gate(probeIdentity,selected);
  $('flashBtn').disabled=busy||!selected||!compatible||
    !$('ack1').checked||!$('ack2').checked;
}
async function getMidi(){
  if(!window.isSecureContext)
    throw new Error('Serve HTTPS: apri il sito pubblico in Chrome.');
  if(!navigator.requestMIDIAccess)
    throw new Error('WebMIDI non disponibile. Usa Chrome Android aggiornato, non il browser interno delle app.');
  if(!midiAccess){
    midiAccess=await navigator.requestMIDIAccess({sysex:true});
    midiAccess.addEventListener('statechange',()=>{
      if(!busy && probeIdentity){
        probeIdentity=null;probePort=null;resetOwner();
        status('probeStatus','Connessione MIDI cambiata: ripeti la verifica.','warn');
        updateButtons();
      }
    });
  }
  return midiAccess;
}
function describeMidi(access){
  const ins=[...access.inputs.values()].filter(x=>x.state!=='disconnected').map(x=>x.name||'?');
  const outs=[...access.outputs.values()].filter(x=>x.state!=='disconnected').map(x=>x.name||'?');
  return 'INGRESSI: '+(ins.join(', ')||'nessuno')+' · USCITE: '+(outs.join(', ')||'nessuna');
}
let selectionId=0;
async function inspectLocal(file){
  const request=++selectionId;
  selected=null;resetOwner();
  $('ack1').checked=$('ack2').checked=false;
  pct(0);
  updateButtons();
  try{
    if(!file)throw new Error('Nessun file selezionato.');
    const raw=new Uint8Array(await file.arrayBuffer());
    const meta=inspectFwsc(raw,file.name);  // true pinned header + loader checks
    const hash=await sha256hex(raw);
    if(request!==selectionId)return;
    selected={raw,meta,hash,name:file.name};
    status('fileStatus','File FM-1 riconosciuto: '+file.name+' · '+meta.product,'ok');
    $('manifestData').textContent=
      'Firmware locale: '+file.name+'\n' +
      'Prodotto: '+meta.product+'\n'+
      'Dimensione: '+meta.size+' byte\n'+
      'SHA-256 calcolato sul file:\n'+hash+
      '\n\nSHA-256 = impronta del file, NON prova di autenticità.\n' +
      (universal?'Confronto con il riepilogo della build.':'Usa soltanto firmware compatibili con questa unità.');
    log('Selected '+file.name+' product '+meta.product+' SHA-256 '+hash);
    if(probeIdentity){
      const err=gate(probeIdentity,selected);
      status('probeStatus','Identità: '+probeIdentity.text+' · Flash: '+flashDescription(probeIdentity)+(err?' · '+err:''),err?'warn':'ok');
    }
  }catch(e){
    if(request!==selectionId)return;
    $('manifestData').textContent='';
    status('fileStatus','FILE RIFIUTATO: '+e.message,'err');
    log('Local FWSC validation failed: '+e.message);
  }
  updateButtons();
}
$('firmware').addEventListener('change',async()=>{
  await inspectLocal($('firmware').files?.[0]);
});
$('ack1').addEventListener('change',updateButtons);
$('ack2').addEventListener('change',updateButtons);
$('ownerAck').addEventListener('change',()=>{
  if(probeIdentity&&selected){
    const err=gate(probeIdentity,selected);
    status('probeStatus','Identità: '+probeIdentity.text+' · Flash: '+flashDescription(probeIdentity)
      +(err?' · '+err:' · Verifica hardware precedente 0x856014 confermata manualmente (non letta ora).'),err?'warn':'ok');
  }
  updateButtons();
});

$('probeBtn').addEventListener('click',async()=>{
  probeIdentity=null;probePort=null;resetOwner();busy=true;updateButtons();
  try{
    status('probeStatus','Richiedo MIDI/SysEx in Chrome…','warn');
    const access=await getMidi(),seen=describeMidi(access);log(seen);
    const ports=[...access.inputs.values()].filter(x=>
      x.state!=='disconnected'&&FM1_PORT.test(x.name||''));
    if(!ports.length)throw new Error('Porta FM-1 non rilevata. '+seen);
    status('probeStatus','FM-1 USB-MIDI trovato. Attendo identità OTA (non scrivo nulla)…','warn');
    const updater=new Updater(access,log);
    const dev=await updater.find();
    if(!dev)
      throw new Error('USB-MIDI visibile ma handshake OTA senza risposta. Non è sicuro flashare: ripristina o verifica il firmware attuale.');
    if(isOta(dev.id)&&!OUR_LOADER(dev.id)){
      const id=dev.id.text;dev.link.close();
      throw new Error('Loader OTA sconosciuto ('+id+'). Nessuna scrittura.');
    }
    probeIdentity=dev.id;probePort=portOf(dev);dev.link.close();
    if(selected && !compatibleDevice(probeIdentity,selected.meta))
      throw new Error('Firmware '+selected.meta.product+' incompatibile con '+probeIdentity.text);
    const error=selected?gate(probeIdentity,selected):'';
    status('probeStatus','Identità OTA verificata: '+probeIdentity.text+
      (isOta(probeIdentity)?' (modalità recupero)':'')+' · Flash: '+flashDescription(probeIdentity)+(error?' · '+error:''),error?'warn':'ok');
    log('Handshake OK '+probeIdentity.text+' · Flash: '+flashDescription(probeIdentity));
  }catch(e){
    probeIdentity=null;probePort=null;resetOwner();
    status('probeStatus','FLASH BLOCCATO: '+e.message,'err');
    log('Probe failed: '+e.message);
  }finally{busy=false;updateButtons();}
});
function stage(name,detail){
  const captions={
    start:'FM-1 riconosciuto. Preparazione OTA…',
    verify:'Verifica firmware / caricamento loader…',
    loader:'Cambio alla modalità OTA: attendo ri-enumerazione USB…',
    write:'SCRITTURA IN CORSO — NON SCOLLEGARE.',
    reboot:'Scrittura conclusa: verifico il riavvio.',
    done:'Installazione completata e identità firmware verificata.'
  };
  status('flashStatus',captions[name]||name,name==='done'?'ok':'warn');
  if(name==='start')pct(5);
  if(name==='verify')pct(Math.min(35,10+Number(detail||0)/6));
  if(name==='loader')pct(40);
  if(name==='write')pct(Math.min(90,42+Number(detail||0)/8));
  if(name==='reboot')pct(95);
  if(name==='done')pct(100);
  log(name+(detail===undefined?'':' '+detail));
}
$('flashBtn').addEventListener('click',async()=>{
  if(!selected||busy||!probeIdentity||gate(probeIdentity,selected)||
    !$('ack1').checked||!$('ack2').checked)return;
  const item=selected;
  const manual=universal || ownerEvidence(probeIdentity,item)?.confirmed===true;
  const suffix=item.hash.slice(0,12);
  if(!confirm('INSTALLAZIONE EXS/MT4\n'+item.name+'\n'+item.meta.product+
    '\nSHA-256: '+suffix+'…'+(manual&&!probeIdentity.flash?'\nJEDEC 856014: confermato da verifica precedente, non letto ora.':'')+'\n\nHai un backup e sei certo della provenienza del file? NON scollegare il cavo durante la scrittura. Procedere?'))return;
  busy=true;updateButtons();pct(1);
  try{
    try{wake=await navigator.wakeLock?.request('screen')}catch(e){log('Wake lock: '+e.message)}
    const second=inspectFwsc(item.raw,item.name);
    if(second.product!==item.meta.product || await sha256hex(item.raw)!==item.hash)
      throw new Error('Il firmware non supera la seconda verifica locale.');
    const access=await getMidi(),updater=new Updater(access,log);
    const current=await updater.find();
    if(!current)throw new Error('Identità OTA non più disponibile; nessuna scrittura.');
    const same=current.id.text===probeIdentity.text && (current.id.flash||0)===(probeIdentity.flash||0);
    const compatible=!gate(current.id,item) && (!manual||samePort(probePort,portOf(current)));
    const booting=isOta(current.id);
    const safeBoot=!booting||OUR_LOADER(current.id);
    current.link.close();
    if(!same||!compatible||!safeBoot)
      throw new Error('L’identità del dispositivo è cambiata, incompatibile o sconosciuta. Nessuna scrittura.');
    const image=logicalImage(item.raw);
    if(booting){
      const ok=await updater.resume(image,stage,{product:item.meta.product,expectedIdentity:probeIdentity.text,expectedFlash:probeIdentity.flash||0,expectedPort:manual?probePort:null});
      if(!ok)throw new Error('Ripresa OTA non completata.');
    }else{
      await updater.install(image,item.meta.product,stage,{allowUnverifiedFelucca:false,expectedIdentity:probeIdentity.text,expectedFlash:probeIdentity.flash||0,expectedPort:manual?probePort:null});
    }
  }catch(e){
    status('flashStatus','INSTALLAZIONE NON CONFERMATA: '+e.message+
      ' · Se il loader è già partito NON usare UBOOT o scollegare ripetutamente: controlla lo stato OTA.','err');
    log('Flash failed '+(e.code||'')+': '+e.message);
  }finally{
    try{await wake?.release()}catch(_){}
    wake=null;busy=false;resetOwner();probeIdentity=null;probePort=null;updateButtons();
  }
});
status('releaseStatus',ownerMode?'Flasher pronto · Collaudo '+ownerLabel+' · vecchia FM1 (rev. 5.1)':'Flasher universale EXS/MT4 · Native: controllo JEDEC e identità estesa (rev. 5.1).','ok');
if(!window.isSecureContext)
  status('probeStatus','Apri questa pagina HTTPS in Chrome Android.','err');
updateButtons();
