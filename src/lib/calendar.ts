import { MONTHS } from './types';
export function calendarMonth(key: string) {
 const legacy=MONTHS.findIndex(m=>m.key===key);
 if(legacy>=0) return {key,label:MONTHS[legacy].label,year:legacy<7?2027:2026,month:legacy+1,active:true};
 const match=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
 if(!match) return null;
 return {key,label:MONTHS[Number(match[2])-1].label,year:Number(match[1]),month:Number(match[2]),active:true};
}
export function calendarSlots(keys: string[]) {
 return [...new Set([...MONTHS.map(m=>m.key),...Array.from({length:5},(_,i)=>`2027-${String(i+8).padStart(2,'0')}`),...keys])].map(calendarMonth).filter((m): m is NonNullable<typeof m>=>!!m).sort((a,b)=>a.year-b.year||a.month-b.month);
}
