const n=(l,e)=>{let[c="",...t]=l.replace(/[^\d.]/g,"").split("."),r=c.replace(/^0+(?=\d)/,"");return t.length===0||e===0?r:`${r||"0"}.${t.join("").slice(0,e)}`};export{n as e};
