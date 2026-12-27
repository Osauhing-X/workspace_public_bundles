import {createHash} from 'node:crypto';
const original=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
 if(String(url)==='https://iseteenindus.oux.ee/@_account/connect/order'){
  if(JSON.parse(options.body).packageId!=='fixture')return new Response(null,{status:403});
  const bytes=Buffer.from('UEsDBBQAAAAIAIU+ml1IYjUNegAAAKAAAAAdAAAAbW9kdWxlcy9maXh0dXJlL21hbmlmZXN0Lmpzb248jEEKwyAQRa9S/lpCsnWfXqKUInFCh8ZRRg0pIXcvUnD5P++9E3l5U3CvnTRzFNjJgD0sVj5KVYLBh6UdIfq6tS0uECzuHegupmEcRhiQ7KxRAkmBfTwNPOVFOZU/Nh8upI1uPalVCrfqifJNrS5RCNf1AwAA//8DAFBLAQIUABQAAAAIAIU+ml1IYjUNegAAAKAAAAAdAAAAAAAAAAAAAAAAAAAAAABtb2R1bGVzL2ZpeHR1cmUvbWFuaWZlc3QuanNvblBLBQYAAAAAAQABAEsAAAC1AAAAAAA=','base64');
  return new Response(bytes,{headers:{'content-type':'application/zip','content-length':String(bytes.length),
    'x-workspace-package-revision':'a'.repeat(40),'x-workspace-catalogue-mode':'test',
    'x-archive-sha256':createHash('sha256').update(bytes).digest('hex')}});
 }
 if(String(url).startsWith('https://'))throw Error('External requests disabled in fixture');
 return original(url,options);
};
