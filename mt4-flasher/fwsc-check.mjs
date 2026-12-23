// SPDX-License-Identifier: GPL-3.0-only
// EXS MT4: generic local FWSC preflight, no pinned release/version/hash.
// Not an authenticity guarantee; users must provide a trusted FM1 MT4 image.
import {productOf, logicalImage} from '../fm1-test-a03/fm1pkg.js?v=a08-owner-2';

const FM1_PRODUCT = /^FM-1_9[0-9]{2}(?:[0-9]{2}|[0-9]{6})?$/;
const LOADER = new TextEncoder().encode('FELUCCA-LOADER-1');
export const MAX_BYTES = 4 * 1024 * 1024;
export const MIN_BYTES = 300000;

function containsBytes(haystack, needle) {
  for (let i = 0, n = haystack.length - needle.length; i <= n; i++) {
    if (haystack[i] !== needle[0]) continue;
    let j = 1;
    for (; j < needle.length && haystack[i + j] === needle[j]; ++j) {}
    if (j === needle.length) return true;
  }
  return false;
}
export function inspectFwsc(data, filename) {
  if (!(data instanceof Uint8Array)) throw new Error('Il file deve essere una sequenza di byte.');
  if (!/\.fwsc$/i.test(filename || '')) throw new Error('Scegli un file .fwsc (non ZIP/BIN).');
  if (data.length < MIN_BYTES || data.length > MAX_BYTES)
    throw new Error('Dimensione non compatibile con un firmware MT4/Felucca.');
  const product = productOf(data);
  if (!FM1_PRODUCT.test(product))
    throw new Error('Identità firmware non FM-1 Felucca 9xx / Native: ' + JSON.stringify(product));
  if (!containsBytes(data, LOADER))
    throw new Error('Loader Felucca mancante: non caricare pacchetti non riconosciuti.');
  const image = logicalImage(data);
  if (image.length !== data.length - 20 || image.length < MIN_BYTES - 20)
    throw new Error('Immagine firmware incompleta.');
  return {product, model: 'FM-1', size: data.length, imageSize: image.length};
}
export function deviceModel(identity) {
  return (identity?.model || '').replace(/^ota-/i, '');
}
export function compatibleDevice(identity, candidate) {
  return !!identity && !!candidate && deviceModel(identity) === candidate.model;
}

// The existing 3-digit packages keep their established legacy behavior.
export const FLASH_PARTS={0x856014:"Puya P25Q80",0xB36014:"UC25HQ80"};
export function flashDescription(id){
  const flash=id?.flash||0;
  return flash ? `${FLASH_PARTS[flash]||"Sconosciuto"} (0x${flash.toString(16).toUpperCase().padStart(6,"0")})` : "non comunicato dal firmware";
}
// Supervised owner test: only this already verified physical unit, the known
// legacy handshake and the exact A08 image. Never infer a chip from FM-1_931.
export const A08_OWNER_SHA="7e303509b046e62e3e43a21c9eccd2196b741ff65e0894f9bb9989be9f6bed36";
export function ownerA08Eligible(identity,candidate,hash,ownerMode){
  return ownerMode===true && identity?.model==="FM-1" && identity?.text==="FM-1_931" &&
    (identity.flash||0)===0 && candidate?.product==="FM-1_99100" &&
    candidate?.size===616895 && hash===A08_OWNER_SHA;
}
// Same owner board, already running the successfully tested A08.
// Require the exact private A09 package and explicit owner confirmation.
export const A09_OWNER_SHA="2ac26cea839f9fa8bba03e215b0a8725313d9347666074f01b00f78f6dd70a04";
export function ownerA09Eligible(identity,candidate,hash,ownerMode){
  return ownerMode===true && identity?.model==="FM-1" && identity?.text==="FM-1_99100" &&
    (identity.flash||0)===0 && candidate?.product==="FM-1_99400" &&
    candidate?.size===616895 && hash===A09_OWNER_SHA;
}
// A10: same verified owner board, currently running A09; exact image only.
export const A10_OWNER_SHA="b2ca54a20f9960130337cbc003ced86f7f40d163d6d7b5978f069a3103403670";
export function ownerA10Eligible(identity,candidate,hash,ownerMode){
  return ownerMode===true && identity?.model==="FM-1" && identity?.text==="FM-1_99400" &&
    (identity.flash||0)===0 && candidate?.product==="FM-1_99500" &&
    candidate?.size===616895 && hash===A10_OWNER_SHA;
}
// Rollback from Native to the original Felucca P7732 R19 ROM909: this exact image only.
export const R19_OWNER_SHA="25ffe21c87a12bb34664d992c11171e32561577faa656dc3117173bf2b2ded3c";
const isR19=(meta,hash)=>meta?.product==="FM-1_932" && meta.size===610201 && hash===R19_OWNER_SHA;
// Owner supplies the digest from the trusted build receipt, never from the file picker.
export function ownerNativeEligible(id,meta,hash,expected){
  const native = s => typeof s==="string" && s.length>8 && FM1_PRODUCT.test(s);
  return id?.model==="FM-1" && id.flash===0 && native(id.text) &&
    meta?.model==="FM-1" && (native(meta.product) || isR19(meta,hash)) &&
    Number.isInteger(meta.size) && meta.size>=MIN_BYTES && meta.size<=1048576 &&
    typeof hash==="string" && /^[a-f0-9]{64}$/.test(hash) && hash===expected;
}
export function flashGate(identity,candidate,owner=null){
  if (!compatibleDevice(identity,candidate))return "Identità FM-1 incompatibile.";
  const flash=identity.flash||0;
  if(flash&&!FLASH_PARTS[flash])return "Chip flash sconosciuto. Nessuna scrittura.";
  const native=candidate.product.length>8;
  const currentNative=identity.text?.length>8&&!/^ota-/i.test(identity.text);
  if((native||currentNative)&&!FLASH_PARTS[flash] &&
    !(owner?.confirmed===true&&owner?.priorJedec===0x856014&&
       (owner.mode==="native"?owner.enabled===true && ownerNativeEligible(identity,candidate,owner.hash,owner.expected):owner.mode==="a10"?ownerA10Eligible(identity,candidate,owner.hash,owner.enabled):owner.mode==="a09"?ownerA09Eligible(identity,candidate,owner.hash,owner.enabled):ownerA08Eligible(identity,candidate,owner.hash,owner.enabled))))return "Per Native serve un JEDEC supportato, verificato sul dispositivo. Nessuna scrittura.";
  return "";
}
