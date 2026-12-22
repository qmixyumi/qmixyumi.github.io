/** Currencies only the newer version of the rate service knows. */
const NEWER=['VND','MOP','AED'];
/** Reference rate from Frankfurter: how many HKD one unit is worth. Only the currency code is sent. */
export async function referenceRate(currency:string):Promise<{rate:number;date:string}>{
 const newer=NEWER.includes(currency),code=encodeURIComponent(currency);
 const res=await fetch('https://api.frankfurter.dev/'+(newer?`v2/rate/${code}/HKD`:`v1/latest?base=${code}&symbols=HKD`),{signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('no rate');
 const x=await res.json() as {date?:string;rate?:number;rates?:{HKD?:number}};
 const rate=newer?x.rate:x.rates?.HKD;
 if(typeof rate!=='number'||!Number.isFinite(rate)||rate<=0)throw Error('no rate');
 // Six figures, not six decimals: one dong is only 0.0003 HKD.
 return {rate:Number(rate.toPrecision(6)),date:x.date||''};
}
