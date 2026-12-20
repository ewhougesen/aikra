// One unit is 0.000001 USDC. Stay in integers through both kinds of calculation.
// An estimate is neither a swap quote nor evidence of payment.
export const policy=Object.freeze({
 currency:'AIKRA',settlement:'USDC',feeBps:500,providerBps:9500,
 paymentsOpen:false,cloudAccess:false
});
export const oneUSDC=1_000_000;
const max=1_000_000*oneUSDC;
const parts=10000/policy.feeBps; // 20 indivisible parts, 19 for API use
export function checkAmount(n,allowZero=false){
 if(!Number.isSafeInteger(n)||n<(allowZero?0:1)||n>max)
  throw new RangeError('Enter '+(allowZero?'0':'0.000001')+' to 1,000,000 USDC.');
 return n;
}
export function readUSDC(s,allowZero=false){
 if(typeof s!=='string'||s.length>16||!/^(?:\d{1,7}(?:[.,]\d{0,6})?|[.,]\d{1,6})$/.test(s.trim()))
  throw new RangeError('Use up to six decimal places and no thousands separators.');
 const [whole,fraction='']=s.trim().split(/[.,]/);
 return checkAmount(Number(whole)*oneUSDC+Number(fraction.padEnd(6,'0')),allowZero);
}
const fmt=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:6});
export const formatUSDC=micros=>fmt.format(checkAmount(micros,true)/oneUSDC);

// A quote must target a multiple of 20 micro-USDC to divide the fee exactly.
// If settlement is different it must be reconciled, never rounded into a fee.
export function splitFunding(settledMicros){
 checkAmount(settledMicros);
 if(settledMicros%parts!==0)throw new RangeError('Use multiples of 0.000020 USDC for an exact 5% split.');
 const feeMicros=settledMicros/parts;
 return {settledMicros,providerMicros:settledMicros-feeMicros,feeMicros};
}
export function planRequest(maxMicros,availableMicros=0){
 checkAmount(maxMicros);
 checkAmount(availableMicros,true);
 const shortfall=Math.max(maxMicros-availableMicros,0);
 if(!shortfall)return {settledMicros:0,providerMicros:0,feeMicros:0,remainingMicros:availableMicros-maxMicros};
 // Only convert the missing portion. The small rounding remainder belongs
 // to the customer's prepaid allocation and never increases the fee rate.
 const required=Math.ceil(shortfall/(parts-1))*parts;
 if(required>max)throw new RangeError('Reduce the request below 950,000 USDC after credits.');
 const split=splitFunding(required);
 return {...split,remainingMicros:availableMicros+split.providerMicros-maxMicros};
}
