import {useEffect,useState} from 'react';
import {serverNow} from './clock';

export function useServerTime() {
  const [time,setTime]=useState(serverNow);
  useEffect(()=>{
    const tick=()=>setTime(serverNow());
    const id=setInterval(tick,500);
    tick();
    return ()=>clearInterval(id);
  },[]);
  return time;
}
